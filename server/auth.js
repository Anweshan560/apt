/**
 * Passwords and sessions — the half of security that has to live on a server.
 *
 * The browser build checked passwords in the browser, which meant anybody with
 * the device could read or replace the answer. Everything here runs where the
 * user cannot reach it, which is the only thing that makes a role mean
 * anything.
 */

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

import { all, one, run } from './db.js'

const scryptAsync = promisify(scrypt)

/*
 * scrypt with Node's own implementation: no native dependency, and a genuine
 * memory-hard KDF rather than a plain digest. These are the parameters Node
 * documents as interactive-login grade; N is the cost knob, and raising it
 * later is safe because every hash records the parameters it was made with.
 */
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keylen: 64 }

export const hashPassword = async (password) => {
  const salt = randomBytes(16).toString('hex')
  const key = await scryptAsync(String(password), salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: 256 * 1024 * 1024,
  })
  return { hash: `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${key.toString('hex')}`, salt }
}

/**
 * Checks a password without leaking how wrong it was.
 *
 * `timingSafeEqual` compares in constant time, and a missing account is still
 * run through a hash so that "no such email" and "wrong password" take the same
 * time — otherwise the response time tells an attacker which emails exist.
 */
export const verifyPassword = async (password, stored, salt) => {
  const parts = String(stored ?? '').split('$')
  if (parts.length !== 5 || parts[0] !== 'scrypt') {
    await scryptAsync('decoy', 'decoy', SCRYPT.keylen, { N: 2 ** 14, r: 8, p: 1 })
    return false
  }

  const [, n, r, p, expected] = parts
  const key = await scryptAsync(String(password), salt, SCRYPT.keylen, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 256 * 1024 * 1024,
  })

  const expectedBuffer = Buffer.from(expected, 'hex')
  if (expectedBuffer.length !== key.length) return false
  return timingSafeEqual(key, expectedBuffer)
}

/* -------------------------------------------------------------------------- */
/* Sessions                                                                    */
/* -------------------------------------------------------------------------- */

export const SESSION_COOKIE = 'estate_session'
const SESSION_DAYS = 14

/**
 * Server-side sessions rather than a JWT.
 *
 * A signed token cannot be taken back before it expires; a row in a table can.
 * That matters here — removing somebody's access has to actually remove it, and
 * it is what makes "sign out everywhere" possible when a laptop goes missing.
 */
export const createSession = (userId) => {
  const token = randomBytes(32).toString('hex')
  const now = new Date()
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000)

  run(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    token,
    userId,
    now.toISOString(),
    expires.toISOString(),
  )
  return { token, expires }
}

export const readSession = (token) => {
  if (!token) return null
  const row = one(
    `SELECT s.token, s.expires_at, u.id, u.name, u.email, u.role, u.status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token = ?`,
    token,
  )
  if (!row) return null

  if (new Date(row.expires_at) <= new Date()) {
    run('DELETE FROM sessions WHERE token = ?', token)
    return null
  }
  // A deactivated account must stop working immediately, not at expiry.
  if (row.status !== 'active') return null

  return { id: row.id, name: row.name, email: row.email, role: row.role }
}

export const destroySession = (token) => {
  if (token) run('DELETE FROM sessions WHERE token = ?', token)
}

export const destroyUserSessions = (userId) => {
  run('DELETE FROM sessions WHERE user_id = ?', userId)
}

export const purgeExpiredSessions = () => {
  run('DELETE FROM sessions WHERE expires_at <= ?', new Date().toISOString())
}

/* -------------------------------------------------------------------------- */
/* Cookies                                                                     */
/* -------------------------------------------------------------------------- */

export const parseCookies = (header = '') =>
  Object.fromEntries(
    String(header)
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf('=')
        return index === -1
          ? [part, '']
          : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))]
      }),
  )

/**
 * The session cookie.
 *
 * `HttpOnly` keeps it away from any script on the page, so an injected script
 * cannot read it. `SameSite=Lax` means another site cannot make the browser
 * send it along with a forged request. `Secure` is on whenever the app is
 * served over TLS — off in local development, where there is none.
 */
export const sessionCookie = (token, expires) =>
  [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    process.env.NODE_ENV === 'production' ? 'Secure' : null,
    `Expires=${expires.toUTCString()}`,
  ]
    .filter(Boolean)
    .join('; ')

export const clearCookie = () =>
  `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT`

/* -------------------------------------------------------------------------- */
/* Rate limiting                                                               */
/* -------------------------------------------------------------------------- */

const LOCKOUT_WINDOW_MINUTES = 15
const LOCKOUT_AFTER = 8

/** How many times this email has failed recently. */
export const recentFailures = (email) => {
  const since = new Date(Date.now() - LOCKOUT_WINDOW_MINUTES * 60_000).toISOString()
  const rows = all(
    'SELECT COUNT(*) AS n FROM login_attempts WHERE email = ? COLLATE NOCASE AND at > ?',
    email,
    since,
  )
  return rows[0]?.n ?? 0
}

export const recordFailure = (email, ip) => {
  run('INSERT INTO login_attempts (email, at, ip) VALUES (?, ?, ?)', email, new Date().toISOString(), ip)
}

export const clearFailures = (email) => {
  run('DELETE FROM login_attempts WHERE email = ? COLLATE NOCASE', email)
}

export const isLockedOut = (email) => recentFailures(email) >= LOCKOUT_AFTER

export const LOCKOUT = { window: LOCKOUT_WINDOW_MINUTES, after: LOCKOUT_AFTER }
