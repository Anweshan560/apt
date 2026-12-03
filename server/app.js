/**
 * The Express app: middleware, the API, and the built client behind it.
 *
 * Kept separate from `index.js` so tests can mount it without opening a port.
 */

import express from 'express'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseCookies, readSession, SESSION_COOKIE } from './auth.js'
import { HttpError } from './permissions.js'
import { releaseExpiredStays, router } from './routes.js'

const here = dirname(fileURLToPath(import.meta.url))

export const createApp = ({ serveClient = true } = {}) => {
  const app = express()

  // Behind a reverse proxy, `req.ip` should be the caller and not the proxy.
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1))
  app.disable('x-powered-by')

  /*
   * Headers a browser enforces on our behalf. `frame-ancestors 'none'` stops
   * the app being framed by another site, which is what a clickjacking attack
   * needs; `nosniff` stops a response being executed as a type it did not
   * declare.
   */
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        // Vite inlines a small style block; scripts stay strictly same-origin.
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    )
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    next()
  })

  // A backup of a large property is the biggest thing posted here.
  app.use(express.json({ limit: '25mb' }))

  app.use((req, _res, next) => {
    req.cookies = parseCookies(req.headers.cookie)
    next()
  })

  /*
   * Who is asking. Read from a session row this process owns, never from
   * anything the client sends besides the opaque token — which is the whole
   * difference from the browser-only version, where a user could simply edit
   * their own role.
   */
  app.use((req, _res, next) => {
    try {
      req.user = readSession(req.cookies?.[SESSION_COOKIE]) ?? null
    } catch {
      req.user = null
    }
    next()
  })

  /*
   * A cookie is sent automatically by the browser, so a form on another site
   * could otherwise make a state-changing request on a signed-in user's behalf.
   * `SameSite=Lax` covers most of it; this closes the rest by insisting a
   * mutating request came from a same-origin page.
   */
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
    const origin = req.headers.origin
    if (!origin) return next() // non-browser callers (curl, tests) send none
    const host = req.headers['x-forwarded-host'] ?? req.headers.host
    try {
      if (new URL(origin).host !== host) {
        return res.status(403).json({ error: 'Cross-site request refused.' })
      }
    } catch {
      return res.status(403).json({ error: 'Cross-site request refused.' })
    }
    return next()
  })

  app.get('/api/health', (_req, res) => res.json({ ok: true, at: new Date().toISOString() }))
  app.use('/api', router)

  app.use('/api', (_req, res) => res.status(404).json({ error: 'No such endpoint.' }))

  /* ---------------------------------------------------------------------- */
  /* The built client                                                        */
  /* ---------------------------------------------------------------------- */

  if (serveClient) {
    const dist = join(here, '..', 'dist')
    if (existsSync(dist)) {
      // Hashed assets can be cached hard; index.html must never be.
      app.use(
        express.static(dist, {
          index: false,
          setHeaders: (res, path) => {
            if (path.endsWith('.html')) res.setHeader('Cache-Control', 'no-store')
            else if (path.includes('/assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
            }
          },
        }),
      )
      // Client-side routing: any unknown path is a page, not a missing file.
      app.get(/.*/, (_req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.sendFile(join(dist, 'index.html'))
      })
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Errors                                                                  */
  /* ---------------------------------------------------------------------- */

  app.use((error, req, res, _next) => {
    const status = error instanceof HttpError ? error.status : 500

    if (status >= 500) {
      // Never let an internal message reach the client; log it instead.
      console.error('[error]', req.method, req.originalUrl, error)
      return res.status(500).json({ error: 'Something went wrong on the server.' })
    }

    const body = { error: error.message }
    if (error.code) body.code = error.code
    if (error.currentVersion !== undefined) {
      body.currentVersion = error.currentVersion
      body.yourVersion = error.yourVersion
    }
    return res.status(status).json(body)
  })

  return app
}

export { releaseExpiredStays }
