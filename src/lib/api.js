/**
 * The client's half of the API.
 *
 * This file used to *be* the database — it read and wrote `localStorage`, and
 * checked permissions in the browser, which meant a user could grant themselves
 * any role by editing one field. Now it is a thin HTTP client and the server
 * owns all of it: identity, permissions, money and history.
 *
 * The session is an HttpOnly cookie the browser attaches on its own, so nothing
 * here ever handles a token — script on the page cannot read it, which is the
 * point.
 */

const BASE = import.meta.env?.VITE_API_URL ?? '/api'

/** Money crosses the wire as whole minor units; only the UI sees a decimal. */
export const MINOR_UNITS = 100

/** A failed request, carrying enough for the UI to respond sensibly. */
export class ApiError extends Error {
  constructor(status, message, body = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    Object.assign(this, body)
  }

  /** Somebody else changed the record first. */
  get isStale() {
    return this.code === 'STALE_WRITE'
  }

  get isAuth() {
    return this.status === 401
  }
}

let onUnauthorized = null

/** Lets the app react to a session that has gone (expired, or revoked). */
export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler
}

const request = async (method, path, body, { signal } = {}) => {
  let response
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      // Send the session cookie, and only to our own origin.
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(0, 'Cannot reach the server. Check your connection.')
  }

  if (response.status === 204) return null

  const text = await response.text()
  let payload = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }

  if (!response.ok) {
    if (response.status === 401) onUnauthorized?.()
    throw new ApiError(
      response.status,
      payload?.error ?? `The server refused that (${response.status}).`,
      payload ?? {},
    )
  }
  return payload
}

const get = (path, options) => request('GET', path, undefined, options)
const post = (path, body) => request('POST', path, body ?? {})
const patch = (path, body) => request('PATCH', path, body ?? {})
const del = (path) => request('DELETE', path, undefined)

/* -------------------------------------------------------------------------- */
/* Auth                                                                        */
/* -------------------------------------------------------------------------- */

export const login = async ({ email, password }) => {
  const { user } = await post('/auth/login', { email, password })
  return user
}

export const logout = () => post('/auth/logout')

/** Who the *server* says we are — the only answer that counts. */
export const me = async () => {
  try {
    const { user } = await get('/auth/me')
    return user
  } catch (error) {
    if (error.status === 401) return null
    throw error
  }
}

/* -------------------------------------------------------------------------- */
/* State                                                                       */
/* -------------------------------------------------------------------------- */

export const fetchAll = async (options) => {
  const state = await get('/state', options)
  return {
    users: state.users ?? [],
    floors: state.floors ?? [],
    apartments: state.apartments ?? [],
    rooms: state.rooms ?? [],
    notices: state.notices ?? [],
    reservations: state.reservations ?? [],
    payments: state.payments ?? [],
    audit: state.audit ?? [],
  }
}

/* -------------------------------------------------------------------------- */
/* Collections                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Every update sends the `version` the client last read. If the row has moved
 * on, the server refuses with 409 rather than letting this write erase whatever
 * happened in between.
 */
const collection = (path) => ({
  create: (payload) => post(path, payload),
  update: (id, patch_) => patch(`${path}/${id}`, patch_),
  remove: (id, version) =>
    del(`${path}/${id}${version === undefined ? '' : `?version=${version}`}`),
})

export const floors = collection('/floors')
export const apartments = collection('/apartments')
export const rooms = collection('/rooms')
export const notices = collection('/notices')
export const reservations = collection('/reservations')
export const users = collection('/users')

export const services = { users, floors, apartments, rooms, notices, reservations }

/* -------------------------------------------------------------------------- */
/* Workflow                                                                    */
/* -------------------------------------------------------------------------- */

export const completeMoveOut = (noticeId) => post(`/notices/${noticeId}/complete`)
export const completeMoveIn = (reservationId) => post(`/reservations/${reservationId}/move-in`)

/* -------------------------------------------------------------------------- */
/* Rent ledger                                                                 */
/* -------------------------------------------------------------------------- */

export const recordRentPayment = (payload) => post('/payments', payload)

/**
 * Payments are voided, never deleted.
 *
 * A ledger you can quietly erase from is not a ledger — the original stays on
 * file with a reason attached, so a mistake and its correction are both visible
 * to whoever reconciles the books later.
 */
export const voidRentPayment = (paymentId, reason) =>
  post(`/payments/${paymentId}/void`, { reason })

export const voidedPayments = () => get('/payments/voided')

/* -------------------------------------------------------------------------- */
/* Cascades, backup, import                                                    */
/* -------------------------------------------------------------------------- */

/** Now a round trip — the counts live where the rows do. */
export const describeCascade = (entity, id) => get(`/cascade/${entity}/${id}`)

export const exportData = () => get('/backup')
export const importData = (backup) => post('/restore', backup)
export const importFromBrowser = (data) => post('/import/browser', { data })

/* -------------------------------------------------------------------------- */
/* Leftovers from the browser-only build                                       */
/* -------------------------------------------------------------------------- */

const LEGACY_PREFIX = 'estate.v2.'
const LEGACY_COLLECTIONS = ['floors', 'apartments', 'rooms', 'notices', 'reservations', 'payments']

/**
 * Data still sitting in this browser from before there was a server.
 *
 * Read only, and only to offer moving it across once. Nothing writes to
 * `localStorage` any more.
 */
export const readLegacyData = () => {
  try {
    const data = {}
    let total = 0
    for (const name of LEGACY_COLLECTIONS) {
      const raw = localStorage.getItem(LEGACY_PREFIX + name)
      const parsed = raw ? JSON.parse(raw) : []
      data[name] = Array.isArray(parsed) ? parsed : []
      total += data[name].length
    }
    return total > 0 ? { data, counts: countsOf(data), total } : null
  } catch {
    return null
  }
}

const countsOf = (data) =>
  Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, rows.length]))

/** Called once the rows are safely on the server. */
export const clearLegacyData = () => {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(LEGACY_PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // Nothing to do — a browser refusing to clear is not worth failing over.
  }
}
