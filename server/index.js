/**
 * Server entry point: open the database, migrate, seed if empty, listen,
 * and keep the housekeeping running.
 */

import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { purgeExpiredSessions } from './auth.js'
import { createApp } from './app.js'
import { close, get, open } from './db.js'
import { releaseExpiredStays } from './routes.js'
import { seed } from './seed.js'

const PORT = Number(process.env.PORT ?? 3000)
const DB_FILE = process.env.DATABASE_FILE ?? './data/estate.sqlite'
const BACKUP_DIR = process.env.BACKUP_DIR ?? './data/backups'
const BACKUP_KEEP = Number(process.env.BACKUP_KEEP ?? 14)

/**
 * A nightly copy of the database file, kept for a fortnight.
 *
 * SQLite's own `VACUUM INTO` writes a consistent snapshot while the app keeps
 * running — copying the file by hand under WAL can capture a torn state. This
 * is on the same disk, so it is protection against a bad restore or a mistaken
 * delete, *not* against losing the machine: copy `data/backups` off the box.
 */
const writeBackup = () => {
  try {
    mkdirSync(BACKUP_DIR, { recursive: true })
    const stamp = new Date().toISOString().replaceAll(':', '-').slice(0, 19)
    get().exec(`VACUUM INTO '${join(BACKUP_DIR, `estate-${stamp}.sqlite`).replaceAll("'", "''")}'`)

    const files = readdirSync(BACKUP_DIR)
      .filter((name) => name.endsWith('.sqlite'))
      .map((name) => ({ name, at: statSync(join(BACKUP_DIR, name)).mtimeMs }))
      .sort((a, b) => b.at - a.at)

    for (const stale of files.slice(BACKUP_KEEP)) rmSync(join(BACKUP_DIR, stale.name))
    console.log(`[backup] wrote a snapshot, keeping ${Math.min(files.length, BACKUP_KEEP)}`)
  } catch (error) {
    // A failed backup must never take the app down, but it must be loud.
    console.error('[backup] FAILED —', error.message)
  }
}

const start = async () => {
  open(DB_FILE)
  console.log(`[db] ${DB_FILE}`)

  if (await seed()) console.log('[db] seeded a fresh database')

  const app = createApp()
  const server = app.listen(PORT, () => {
    console.log(`[server] listening on http://localhost:${PORT}`)
    if (process.env.NODE_ENV !== 'production') {
      console.log('[server] development mode — demo accounts are available')
    }
  })

  /* Housekeeping. Unref'd so none of it holds the process open on shutdown. */
  const hourly = setInterval(() => {
    purgeExpiredSessions()
    try {
      releaseExpiredStays(null)
    } catch (error) {
      console.error('[sweep] failed —', error.message)
    }
  }, 3600_000)
  hourly.unref()

  const daily = setInterval(writeBackup, 86400_000)
  daily.unref()
  writeBackup()

  /*
   * Finish in-flight requests, then close the database cleanly so WAL is
   * checkpointed rather than left for the next start to recover.
   */
  const shutdown = (signal) => {
    console.log(`[server] ${signal} — shutting down`)
    server.close(() => {
      clearInterval(hourly)
      clearInterval(daily)
      close()
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 10_000).unref()
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

start().catch((error) => {
  console.error('[server] failed to start —', error)
  process.exit(1)
})
