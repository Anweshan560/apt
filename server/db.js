/**
 * The database: one SQLite file, opened once, migrated on boot.
 *
 * `node:sqlite` is built into Node, so there is no native module to compile and
 * nothing to install on the host. SQLite is a real database here, not a
 * placeholder — a single property with a handful of staff is orders of
 * magnitude below what it handles comfortably, and "the backup is one file" is
 * a genuine operational advantage.
 *
 * Every statement in the app goes through this module, so moving to Postgres
 * later means rewriting this file and nothing above it.
 */

import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/* -------------------------------------------------------------------------- */
/* Connection                                                                  */
/* -------------------------------------------------------------------------- */

let db = null

export const open = (file = process.env.DATABASE_FILE ?? './data/estate.sqlite') => {
  if (db) return db

  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  db = new DatabaseSync(file)

  /*
   * WAL lets readers carry on while a write is in flight, which is what keeps
   * the app responsive when two people are working at once. `FULL` synchronous
   * is the setting that means a committed payment survives the machine losing
   * power — the whole point of moving off the browser.
   */
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')

  migrate(db)
  return db
}

export const get = () => db ?? open()

export const close = () => {
  db?.close()
  db = null
}

/* -------------------------------------------------------------------------- */
/* Migrations                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Schema changes, in order, applied once each.
 *
 * Two conventions run through every table:
 *
 *   `version`  bumped on every write. A client sends the version it read, and
 *              a write against a stale one is refused rather than silently
 *              overwriting somebody else's edit.
 *   money      stored as INTEGER **minor units** (paisa, cents). Floats cannot
 *              represent a tenth exactly, so they must never hold money that
 *              gets added up.
 */
const MIGRATIONS = [
  {
    name: '001-initial',
    up: `
      CREATE TABLE users (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone         TEXT NOT NULL DEFAULT '',
        role          TEXT NOT NULL CHECK (role IN ('admin','manager','staff','viewer')),
        status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        created_at    TEXT NOT NULL,
        version       INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE sessions (
        token      TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE INDEX sessions_expiry ON sessions(expires_at);

      CREATE TABLE floors (
        id         TEXT PRIMARY KEY,
        number     INTEGER NOT NULL UNIQUE,
        label      TEXT NOT NULL DEFAULT '',
        notes      TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        version    INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE apartments (
        id             TEXT PRIMARY KEY,
        floor_id       TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        number         TEXT NOT NULL,
        type           TEXT NOT NULL,
        price          INTEGER NOT NULL DEFAULT 0,
        status         TEXT NOT NULL CHECK (status IN ('available','occupied','reserved')),
        occupied_since TEXT,
        notes          TEXT NOT NULL DEFAULT '',
        created_at     TEXT NOT NULL,
        version        INTEGER NOT NULL DEFAULT 1,
        UNIQUE (floor_id, number)
      );

      CREATE TABLE rooms (
        id             TEXT PRIMARY KEY,
        floor_id       TEXT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
        name           TEXT NOT NULL,
        type           TEXT NOT NULL,
        capacity       INTEGER NOT NULL DEFAULT 0,
        price          INTEGER NOT NULL DEFAULT 0,
        status         TEXT NOT NULL CHECK (status IN ('available','occupied','reserved')),
        occupied_since TEXT,
        notes          TEXT NOT NULL DEFAULT '',
        created_at     TEXT NOT NULL,
        version        INTEGER NOT NULL DEFAULT 1,
        UNIQUE (floor_id, name)
      );

      CREATE TABLE notices (
        id            TEXT PRIMARY KEY,
        room_id       TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        occupant_name TEXT NOT NULL DEFAULT '',
        phone         TEXT NOT NULL DEFAULT '',
        notice_date   TEXT NOT NULL DEFAULT '',
        move_out_date TEXT NOT NULL DEFAULT '',
        status        TEXT NOT NULL DEFAULT 'active',
        moved_out_on  TEXT,
        notes         TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL,
        version       INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX notices_room ON notices(room_id);

      CREATE TABLE reservations (
        id               TEXT PRIMARY KEY,
        scope            TEXT NOT NULL DEFAULT 'room' CHECK (scope IN ('room','apartment')),
        room_id          TEXT REFERENCES rooms(id) ON DELETE CASCADE,
        apartment_id     TEXT REFERENCES apartments(id) ON DELETE CASCADE,
        guest_name       TEXT NOT NULL DEFAULT '',
        phone            TEXT NOT NULL DEFAULT '',
        expected_move_in TEXT NOT NULL DEFAULT '',
        duration_mode    TEXT NOT NULL DEFAULT 'until' CHECK (duration_mode IN ('until','open','hours')),
        until_date       TEXT NOT NULL DEFAULT '',
        hours            INTEGER NOT NULL DEFAULT 0,
        total_amount     INTEGER NOT NULL DEFAULT 0,
        paid_amount      INTEGER NOT NULL DEFAULT 0,
        status           TEXT NOT NULL DEFAULT 'held',
        moved_in_on      TEXT,
        ended_on         TEXT,
        notes            TEXT NOT NULL DEFAULT '',
        created_at       TEXT NOT NULL,
        version          INTEGER NOT NULL DEFAULT 1,
        CHECK (
          (scope = 'room'      AND room_id      IS NOT NULL) OR
          (scope = 'apartment' AND apartment_id IS NOT NULL)
        )
      );
      CREATE INDEX reservations_room ON reservations(room_id);
      CREATE INDEX reservations_apartment ON reservations(apartment_id);

      /*
       * The rent ledger. Append-only by intention: a payment is a record that
       * money changed hands, so it is never edited. Correcting one means
       * voiding it, which leaves both the original and the correction visible.
       */
      CREATE TABLE payments (
        id            TEXT PRIMARY KEY,
        scope         TEXT NOT NULL DEFAULT 'room' CHECK (scope IN ('room','apartment')),
        kind          TEXT NOT NULL DEFAULT 'rent' CHECK (kind IN ('rent','deposit')),
        room_id       TEXT REFERENCES rooms(id) ON DELETE CASCADE,
        apartment_id  TEXT REFERENCES apartments(id) ON DELETE CASCADE,
        occupant_name TEXT NOT NULL DEFAULT '',
        amount        INTEGER NOT NULL CHECK (amount > 0),
        paid_on       TEXT NOT NULL,
        period        TEXT,
        note          TEXT NOT NULL DEFAULT '',
        voided_at     TEXT,
        voided_by     TEXT,
        void_reason   TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL,
        created_by    TEXT,
        CHECK (kind = 'deposit' OR period IS NOT NULL)
      );
      CREATE INDEX payments_room ON payments(room_id);
      CREATE INDEX payments_apartment ON payments(apartment_id);
      CREATE INDEX payments_paid_on ON payments(paid_on);
      CREATE INDEX payments_period ON payments(period);

      CREATE TABLE audit (
        id         TEXT PRIMARY KEY,
        at         TEXT NOT NULL,
        user_id    TEXT,
        user_name  TEXT NOT NULL DEFAULT '',
        user_role  TEXT,
        action     TEXT NOT NULL,
        summary    TEXT NOT NULL DEFAULT '',
        entity     TEXT,
        entity_id  TEXT,
        ip         TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX audit_at ON audit(at DESC);

      /* Failed sign-ins, so an account can be slowed down under guessing. */
      CREATE TABLE login_attempts (
        email   TEXT NOT NULL,
        at      TEXT NOT NULL,
        ip      TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX login_attempts_email ON login_attempts(email, at);
    `,
  },
]

const migrate = (database) => {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `)

  const applied = new Set(
    database.prepare('SELECT name FROM schema_migrations').all().map((row) => row.name),
  )

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue
    // Each migration is one transaction: it lands whole or not at all.
    database.exec('BEGIN')
    try {
      database.exec(migration.up)
      database
        .prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)')
        .run(migration.name, new Date().toISOString())
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw new Error(`Migration ${migration.name} failed: ${error.message}`)
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** Runs `fn` inside a transaction, rolling back if it throws. */
export const transaction = (fn) => {
  const database = get()
  database.exec('BEGIN IMMEDIATE')
  try {
    const result = fn(database)
    database.exec('COMMIT')
    return result
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export const all = (sql, ...params) => get().prepare(sql).all(...params)
export const one = (sql, ...params) => get().prepare(sql).get(...params) ?? null
export const run = (sql, ...params) => get().prepare(sql).run(...params)
