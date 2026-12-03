/**
 * The pieces every route needs: ids, money, optimistic concurrency, the audit
 * trail, and the row/JSON translation.
 */

import { randomUUID } from 'node:crypto'

import { one, run } from './db.js'
import { badRequest, conflict, notFound } from './permissions.js'

export const uid = (prefix) => `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 16)}`

export const now = () => new Date().toISOString()

/* -------------------------------------------------------------------------- */
/* Money                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Money is an integer number of minor units — paisa, cents — everywhere on the
 * server and everywhere on the wire.
 *
 * `0.1 + 0.2 !== 0.3` in binary floating point, and rent gets added up. Storing
 * whole minor units means every total is exact, and the only place a decimal
 * point exists is the moment a human reads or types one.
 */
export const MINOR_UNITS = 100

export const toMinor = (major) => Math.round((Number(major) || 0) * MINOR_UNITS)

export const assertMoney = (value, field = 'amount') => {
  const n = Number(value)
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw badRequest(`${field} must be a whole number of minor units.`)
  }
  if (n < 0) throw badRequest(`${field} cannot be negative.`)
  if (n > Number.MAX_SAFE_INTEGER) throw badRequest(`${field} is impossibly large.`)
  return n
}

/* -------------------------------------------------------------------------- */
/* Optimistic concurrency                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Refuses a write built on a stale read.
 *
 * Every row carries a `version`. A client sends back the version it was looking
 * at; if the row has moved on since, somebody else got there first and this
 * write would silently erase their change. Rejecting with 409 lets the client
 * re-read and show what actually happened, which is the honest outcome —
 * last-write-wins just loses data quietly.
 *
 * A request that sends no version is treated as deliberate ("save regardless"),
 * which keeps internal callers and scripts simple.
 */
export const checkVersion = (table, id, expected) => {
  const row = one(`SELECT version FROM ${table} WHERE id = ?`, id)
  if (!row) throw notFound()
  if (expected === undefined || expected === null) return row.version
  if (Number(expected) !== row.version) {
    throw conflict('Somebody else changed this while you were working on it.', {
      code: 'STALE_WRITE',
      yourVersion: Number(expected),
      currentVersion: row.version,
    })
  }
  return row.version
}

/* -------------------------------------------------------------------------- */
/* Audit                                                                       */
/* -------------------------------------------------------------------------- */

export const recordAudit = (req, action, summary, extra = {}) => {
  run(
    `INSERT INTO audit (id, at, user_id, user_name, user_role, action, summary, entity, entity_id, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    uid('aud'),
    now(),
    req.user?.id ?? null,
    req.user?.name ?? 'Someone not signed in',
    req.user?.role ?? null,
    action,
    summary,
    extra.entity ?? null,
    extra.entityId ?? null,
    req.ip ?? '',
  )
}

/* -------------------------------------------------------------------------- */
/* Row <-> JSON                                                                */
/* -------------------------------------------------------------------------- */

const toCamel = (key) => key.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
const toSnake = (key) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

/** SQLite rows are null-prototype and snake_case; the API is camelCase JSON. */
export const rowToJson = (row) => {
  if (!row) return null
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [toCamel(key), value]))
}

export const rowsToJson = (rows) => rows.map(rowToJson)

/**
 * Picks only the fields a caller is allowed to set, and renames them for SQL.
 * Anything else in the body is ignored rather than trusted — a client cannot
 * smuggle in `version`, `id` or `created_at`.
 */
export const pick = (body, fields) => {
  const out = {}
  for (const field of fields) {
    if (body[field] !== undefined) out[toSnake(field)] = body[field]
  }
  return out
}

/** Builds `SET a = ?, b = ?` plus the values, always bumping the version. */
export const setClause = (patch) => {
  const keys = Object.keys(patch)
  const sql = [...keys.map((k) => `${k} = ?`), 'version = version + 1'].join(', ')
  return { sql, values: keys.map((k) => patch[k]) }
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

export const str = (value, field, { max = 200, required = false } = {}) => {
  const text = String(value ?? '').trim()
  if (required && !text) throw badRequest(`${field} is required.`)
  if (text.length > max) throw badRequest(`${field} is too long (max ${max}).`)
  return text
}

export const oneOf = (value, allowed, field) => {
  if (!allowed.includes(value)) {
    throw badRequest(`${field} must be one of: ${allowed.join(', ')}.`)
  }
  return value
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const PERIOD = /^\d{4}-\d{2}$/

export const dateOnly = (value, field, { required = false } = {}) => {
  const text = String(value ?? '').trim()
  if (!text) {
    if (required) throw badRequest(`${field} is required.`)
    return ''
  }
  if (!DATE.test(text)) throw badRequest(`${field} must look like 2026-08-24.`)
  return text
}

export const period = (value, field) => {
  const text = String(value ?? '').trim()
  if (!PERIOD.test(text)) throw badRequest(`${field} must look like 2026-08.`)
  return text
}

export const today = () => new Date().toISOString().slice(0, 10)
