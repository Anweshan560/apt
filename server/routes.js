/**
 * Every endpoint the app talks to.
 *
 * Three rules run through all of them:
 *   - permission is checked here, on the server, before anything is written;
 *   - a write bumps the row's `version`, and a caller sending a stale one is
 *     refused rather than allowed to overwrite somebody else's change;
 *   - money crosses the wire as whole minor units, never as a decimal.
 */

import { Router } from 'express'

import {
  clearCookie,
  clearFailures,
  createSession,
  destroySession,
  destroyUserSessions,
  hashPassword,
  isLockedOut,
  LOCKOUT,
  recordFailure,
  SESSION_COOKIE,
  sessionCookie,
  verifyPassword,
} from './auth.js'
import { all, one, run, transaction } from './db.js'
import {
  assertMoney,
  checkVersion,
  dateOnly,
  now,
  oneOf,
  period as asPeriod,
  pick,
  recordAudit,
  rowsToJson,
  rowToJson,
  setClause,
  str,
  today,
  uid,
} from './core.js'
import { badRequest, forbidden, HttpError, may, notFound } from './permissions.js'

export const router = Router()

/** Wraps an async handler so a rejection reaches the error middleware. */
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

/** Throws unless the signed-in user holds `permission`. */
const demand = (req, permission) => {
  if (!req.user) throw new HttpError(401, 'Sign in to continue.')
  if (!may(req.user.role, permission)) throw forbidden()
}

const signedIn = (req) => {
  if (!req.user) throw new HttpError(401, 'Sign in to continue.')
}

const strip = (user) => {
  const copy = { ...user }
  delete copy.passwordHash
  delete copy.passwordSalt
  return copy
}

/* ========================================================================== */
/* Auth                                                                       */
/* ========================================================================== */

router.post(
  '/auth/login',
  handle(async (req, res) => {
    const email = str(req.body?.email, 'Email', { required: true }).toLowerCase()
    const password = String(req.body?.password ?? '')

    if (isLockedOut(email)) {
      throw new HttpError(429, `Too many attempts. Wait ${LOCKOUT.window} minutes and try again.`)
    }

    const user = one('SELECT * FROM users WHERE email = ? COLLATE NOCASE', email)
    /*
     * The hash runs even when there is no such account, so a wrong email and a
     * wrong password take the same time. Without that, response timing tells an
     * attacker which addresses are registered.
     */
    const ok = await verifyPassword(password, user?.password_hash ?? '', user?.password_salt ?? '')

    if (!user || !ok) {
      recordFailure(email, req.ip ?? '')
      throw new HttpError(401, 'Incorrect email or password.')
    }
    if (user.status !== 'active') {
      throw new HttpError(403, 'This account is inactive. Contact an administrator.')
    }

    clearFailures(email)
    const { token, expires } = createSession(user.id)
    res.setHeader('Set-Cookie', sessionCookie(token, expires))

    req.user = { id: user.id, name: user.name, role: user.role }
    recordAudit(req, 'auth.login', `${user.name} signed in`)
    res.json({ user: strip(rowToJson(user)) })
  }),
)

router.post(
  '/auth/logout',
  handle(async (req, res) => {
    destroySession(req.cookies?.[SESSION_COOKIE])
    res.setHeader('Set-Cookie', clearCookie())
    res.json({ ok: true })
  }),
)

router.get(
  '/auth/me',
  handle(async (req, res) => {
    signedIn(req)
    res.json({ user: req.user })
  }),
)

/* ========================================================================== */
/* One snapshot of everything the app draws                                   */
/* ========================================================================== */

router.get(
  '/state',
  handle(async (req, res) => {
    signedIn(req)
    releaseExpiredStays(req)

    const isAdmin = req.user.role === 'admin'
    res.json({
      users: isAdmin ? rowsToJson(all('SELECT * FROM users')).map(strip) : [],
      floors: rowsToJson(all('SELECT * FROM floors ORDER BY number')),
      apartments: rowsToJson(all('SELECT * FROM apartments')),
      rooms: rowsToJson(all('SELECT * FROM rooms')),
      notices: rowsToJson(all('SELECT * FROM notices')),
      reservations: rowsToJson(all('SELECT * FROM reservations')),
      payments: rowsToJson(
        all('SELECT * FROM payments WHERE voided_at IS NULL ORDER BY paid_on DESC'),
      ),
      audit: isAdmin ? rowsToJson(all('SELECT * FROM audit ORDER BY at DESC LIMIT 500')) : [],
      serverTime: now(),
    })
  }),
)

/* ========================================================================== */
/* Generic CRUD                                                               */
/* ========================================================================== */

/**
 * Builds the routes a collection needs.
 *
 * Doing it once means the permission check, the version check and the audit
 * entry cannot be present on one table and forgotten on another — exactly the
 * kind of gap that becomes a hole.
 *
 * `permissionFor` is a function rather than a string because the answer can
 * depend on *what* is being changed: staff may move a room's status but not
 * reshape the map.
 */
const crud = ({ path, table, prefix, label, fields, permissionFor, beforeWrite, describeDelete }) => {
  const permission = permissionFor ?? (() => 'structure')

  router.post(
    path,
    handle(async (req, res) => {
      demand(req, permission(req.body ?? {}, req))
      const patch = pick(req.body ?? {}, fields)
      beforeWrite?.(patch, req, null)

      const id = uid(prefix)
      const columns = ['id', 'created_at', ...Object.keys(patch)]
      const values = [id, now(), ...Object.values(patch)]
      run(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        ...values,
      )

      const row = one(`SELECT * FROM ${table} WHERE id = ?`, id)
      recordAudit(req, `${label}.create`, `Added ${describe(label, row)}`, {
        entity: table,
        entityId: id,
      })
      res.status(201).json(rowToJson(row))
    }),
  )

  router.patch(
    `${path}/:id`,
    handle(async (req, res) => {
      demand(req, permission(req.body ?? {}, req))
      const { id } = req.params
      checkVersion(table, id, req.body?.version)

      const patch = pick(req.body ?? {}, fields)
      beforeWrite?.(patch, req, id)
      if (Object.keys(patch).length === 0) throw badRequest('Nothing to change.')

      const { sql, values } = setClause(patch)
      run(`UPDATE ${table} SET ${sql} WHERE id = ?`, ...values, id)

      const row = one(`SELECT * FROM ${table} WHERE id = ?`, id)
      recordAudit(req, `${label}.update`, `Changed ${describe(label, row)}`, {
        entity: table,
        entityId: id,
      })
      res.json(rowToJson(row))
    }),
  )

  router.delete(
    `${path}/:id`,
    handle(async (req, res) => {
      demand(req, 'structure')
      const { id } = req.params
      const row = one(`SELECT * FROM ${table} WHERE id = ?`, id)
      if (!row) throw notFound()
      checkVersion(table, id, req.query?.version)

      // Say what went with it *before* the rows are gone.
      const taken = describeDelete?.(id)
      transaction(() => run(`DELETE FROM ${table} WHERE id = ?`, id))

      recordAudit(req, `${label}.remove`, `Deleted ${describe(label, row)}${taken ? ` — ${taken}` : ''}`, {
        entity: table,
        entityId: id,
      })
      res.json({ ok: true })
    }),
  )
}

const describe = (label, row) => {
  if (!row) return label
  if (row.name) return `${label} ${row.name}`
  if (row.number !== undefined && row.number !== null) return `${label} ${row.number}`
  return label
}

/* -------------------------------------------------------------------------- */
/* What a delete takes with it                                                 */
/* -------------------------------------------------------------------------- */

const countIn = (sql, ids) =>
  ids.length === 0 ? 0 : one(sql.replace('?IN?', ids.map(() => '?').join(',')), ...ids).n

const cascadeOf = (entity, id) => {
  if (entity === 'floors') {
    const rooms = all('SELECT id FROM rooms WHERE floor_id = ?', id).map((r) => r.id)
    const units = all('SELECT id FROM apartments WHERE floor_id = ?', id).map((a) => a.id)
    return {
      rooms: rooms.length,
      apartments: units.length,
      records:
        countIn('SELECT COUNT(*) AS n FROM notices WHERE room_id IN (?IN?)', rooms) +
        countIn('SELECT COUNT(*) AS n FROM reservations WHERE room_id IN (?IN?)', rooms) +
        countIn('SELECT COUNT(*) AS n FROM reservations WHERE apartment_id IN (?IN?)', units),
      payments:
        countIn(
          'SELECT COUNT(*) AS n FROM payments WHERE voided_at IS NULL AND room_id IN (?IN?)',
          rooms,
        ) +
        countIn(
          'SELECT COUNT(*) AS n FROM payments WHERE voided_at IS NULL AND apartment_id IN (?IN?)',
          units,
        ),
    }
  }
  if (entity === 'rooms') {
    return {
      records:
        countIn('SELECT COUNT(*) AS n FROM notices WHERE room_id IN (?IN?)', [id]) +
        countIn('SELECT COUNT(*) AS n FROM reservations WHERE room_id IN (?IN?)', [id]),
      payments: countIn(
        'SELECT COUNT(*) AS n FROM payments WHERE voided_at IS NULL AND room_id IN (?IN?)',
        [id],
      ),
    }
  }
  if (entity === 'apartments') {
    return {
      records: countIn('SELECT COUNT(*) AS n FROM reservations WHERE apartment_id IN (?IN?)', [id]),
      payments: countIn(
        'SELECT COUNT(*) AS n FROM payments WHERE voided_at IS NULL AND apartment_id IN (?IN?)',
        [id],
      ),
    }
  }
  return {}
}

router.get(
  '/cascade/:entity/:id',
  handle(async (req, res) => {
    signedIn(req)
    res.json(cascadeOf(req.params.entity, req.params.id))
  }),
)

const summariseCascade = (entity) => (id) => {
  const c = cascadeOf(entity, id)
  return `${c.records ?? 0} record(s), ${c.payments ?? 0} payment(s)`
}

/* -------------------------------------------------------------------------- */
/* Occupancy stamp: the rule every path must obey                              */
/* -------------------------------------------------------------------------- */

const stampOccupancy = (patch, table, id) => {
  if (patch.status === undefined) return
  if (patch.status !== 'occupied') {
    // The occupancy is over. Its payments stay on the ledger.
    patch.occupied_since = null
    return
  }
  const current = id ? one(`SELECT occupied_since FROM ${table} WHERE id = ?`, id) : null
  patch.occupied_since = current?.occupied_since || today()
}

const VACANCY = ['available', 'occupied', 'reserved']

/** Only a status change is open to staff; anything else reshapes the map. */
const structureOrStatus = (body) => {
  const keys = Object.keys(body).filter((k) => k !== 'version')
  return keys.length === 1 && keys[0] === 'status' ? 'roomStatus' : 'structure'
}

/* ========================================================================== */
/* Collections                                                                */
/* ========================================================================== */

crud({
  path: '/floors',
  table: 'floors',
  prefix: 'flr',
  label: 'floor',
  fields: ['number', 'label', 'notes'],
  beforeWrite: (patch) => {
    if (patch.number !== undefined) patch.number = Number(patch.number)
  },
  describeDelete: summariseCascade('floors'),
})

crud({
  path: '/apartments',
  table: 'apartments',
  prefix: 'apt',
  label: 'apartment',
  fields: ['floorId', 'number', 'type', 'price', 'status', 'notes'],
  permissionFor: structureOrStatus,
  beforeWrite: (patch, req, id) => {
    if (patch.price !== undefined) patch.price = assertMoney(patch.price, 'Price')
    if (patch.status !== undefined) oneOf(patch.status, VACANCY, 'Status')
    stampOccupancy(patch, 'apartments', id)
  },
  describeDelete: summariseCascade('apartments'),
})

crud({
  path: '/rooms',
  table: 'rooms',
  prefix: 'rm',
  label: 'room',
  fields: ['floorId', 'name', 'type', 'capacity', 'price', 'status', 'notes'],
  permissionFor: structureOrStatus,
  beforeWrite: (patch, req, id) => {
    if (patch.price !== undefined) patch.price = assertMoney(patch.price, 'Price')
    if (patch.capacity !== undefined) patch.capacity = Number(patch.capacity) || 0
    if (patch.status !== undefined) oneOf(patch.status, VACANCY, 'Status')
    stampOccupancy(patch, 'rooms', id)
  },
  describeDelete: summariseCascade('rooms'),
})

crud({
  path: '/notices',
  table: 'notices',
  prefix: 'ntc',
  label: 'notice',
  fields: ['roomId', 'occupantName', 'phone', 'noticeDate', 'moveOutDate', 'status', 'notes'],
  beforeWrite: (patch) => {
    if (patch.move_out_date !== undefined) patch.move_out_date = dateOnly(patch.move_out_date, 'Move-out date')
    if (patch.notice_date !== undefined) patch.notice_date = dateOnly(patch.notice_date, 'Notice date')
  },
})

crud({
  path: '/reservations',
  table: 'reservations',
  prefix: 'rsv',
  label: 'booking',
  fields: [
    'scope', 'roomId', 'apartmentId', 'guestName', 'phone', 'expectedMoveIn',
    'durationMode', 'untilDate', 'hours', 'totalAmount', 'paidAmount', 'status', 'notes',
  ],
  beforeWrite: (patch) => {
    if (patch.total_amount !== undefined) patch.total_amount = assertMoney(patch.total_amount, 'Total')
    if (patch.paid_amount !== undefined) patch.paid_amount = assertMoney(patch.paid_amount, 'Paid')
    if (patch.duration_mode !== undefined) oneOf(patch.duration_mode, ['until', 'open', 'hours'], 'Duration')
    if (patch.expected_move_in !== undefined) {
      patch.expected_move_in = dateOnly(patch.expected_move_in, 'Move-in date')
    }
    if (patch.until_date !== undefined) patch.until_date = dateOnly(patch.until_date, 'Until date')
    if (patch.hours !== undefined) patch.hours = Number(patch.hours) || 0
  },
})

/* ========================================================================== */
/* Rent ledger — append-only                                                  */
/* ========================================================================== */

router.post(
  '/payments',
  handle(async (req, res) => {
    demand(req, 'rent')
    const body = req.body ?? {}
    const scope = oneOf(body.scope ?? 'room', ['room', 'apartment'], 'Scope')
    const kind = oneOf(body.kind ?? 'rent', ['rent', 'deposit'], 'Kind')
    const isUnit = scope === 'apartment'

    const table = isUnit ? 'apartments' : 'rooms'
    const targetId = isUnit ? body.apartmentId : body.roomId
    const target = one(`SELECT * FROM ${table} WHERE id = ?`, targetId)
    if (!target) throw notFound('That space no longer exists.')
    if (target.status !== 'occupied') throw badRequest('Only a space that is taken has rent to collect.')

    const amount = assertMoney(body.amount, 'Amount')
    if (amount <= 0) throw badRequest('Enter an amount greater than zero.')

    const paidOn = dateOnly(body.paidOn, 'Payment date', { required: true })
    if (paidOn > today()) throw badRequest('That day has not happened yet.')

    // A deposit is money held, not earned: it settles no month, and giving it
    // one would make that month read as paid.
    const period = kind === 'deposit' ? null : asPeriod(body.period || paidOn.slice(0, 7), 'Month')

    const id = uid('pay')
    run(
      `INSERT INTO payments
         (id, scope, kind, room_id, apartment_id, occupant_name, amount, paid_on, period, note, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      scope,
      kind,
      isUnit ? null : targetId,
      isUnit ? targetId : null,
      str(body.occupantName, 'Name', { max: 120 }),
      amount,
      paidOn,
      period,
      str(body.note, 'Note', { max: 500 }),
      now(),
      req.user.id,
    )

    const row = one('SELECT * FROM payments WHERE id = ?', id)
    recordAudit(
      req,
      'payment.record',
      `Recorded ${kind} of ${amount} minor units for ${target.name ?? `Apartment ${target.number}`}` +
        `${period ? ` (${period})` : ''}`,
      { entity: 'payments', entityId: id },
    )
    res.status(201).json(rowToJson(row))
  }),
)

/**
 * Payments are never deleted, only voided.
 *
 * A ledger you can quietly erase from is not a ledger. Voiding keeps the
 * original row, records who did it and why, and leaves both the mistake and its
 * correction visible to anyone auditing later.
 */
router.post(
  '/payments/:id/void',
  handle(async (req, res) => {
    demand(req, 'rent')
    const row = one('SELECT * FROM payments WHERE id = ?', req.params.id)
    if (!row) throw notFound('That payment no longer exists.')
    if (row.voided_at) throw badRequest('That payment is already void.')

    run(
      'UPDATE payments SET voided_at = ?, voided_by = ?, void_reason = ? WHERE id = ?',
      now(),
      req.user.id,
      str(req.body?.reason, 'Reason', { max: 300 }),
      row.id,
    )
    recordAudit(req, 'payment.void', `Voided a payment of ${row.amount} dated ${row.paid_on}`, {
      entity: 'payments',
      entityId: row.id,
    })
    res.json({ ok: true })
  }),
)

/** Voided rows, for anyone reconciling the books. */
router.get(
  '/payments/voided',
  handle(async (req, res) => {
    demand(req, 'rent')
    res.json(rowsToJson(all('SELECT * FROM payments WHERE voided_at IS NOT NULL ORDER BY voided_at DESC')))
  }),
)

/* ========================================================================== */
/* Workflow                                                                   */
/* ========================================================================== */

router.post(
  '/notices/:id/complete',
  handle(async (req, res) => {
    demand(req, 'structure')
    const notice = one('SELECT * FROM notices WHERE id = ?', req.params.id)
    if (!notice) throw notFound('That notice no longer exists.')

    transaction(() => {
      const stillHeld = one(
        `SELECT COUNT(*) AS n FROM reservations
          WHERE room_id = ? AND status IN ('held','confirmed')`,
        notice.room_id,
      ).n
      run(
        'UPDATE rooms SET status = ?, occupied_since = NULL, version = version + 1 WHERE id = ?',
        stillHeld > 0 ? 'reserved' : 'available',
        notice.room_id,
      )
      run(
        'UPDATE notices SET status = ?, moved_out_on = ?, version = version + 1 WHERE id = ?',
        'completed',
        now(),
        notice.id,
      )
    })

    recordAudit(req, 'notice.complete', `${notice.occupant_name || 'Someone'} moved out`, {
      entity: 'notices',
      entityId: notice.id,
    })
    res.json({ ok: true })
  }),
)

router.post(
  '/reservations/:id/move-in',
  handle(async (req, res) => {
    demand(req, 'structure')
    const booking = one('SELECT * FROM reservations WHERE id = ?', req.params.id)
    if (!booking) throw notFound('That booking no longer exists.')

    transaction(() => {
      if (booking.scope === 'apartment') {
        const unit = one('SELECT * FROM apartments WHERE id = ?', booking.apartment_id)
        if (!unit) throw notFound('That apartment no longer exists.')
        run(
          'UPDATE apartments SET status = ?, occupied_since = ?, version = version + 1 WHERE id = ?',
          'occupied',
          unit.occupied_since || today(),
          unit.id,
        )
      } else {
        const room = one('SELECT * FROM rooms WHERE id = ?', booking.room_id)
        if (!room) throw notFound('That room no longer exists.')
        if (room.status === 'occupied') {
          throw badRequest(`${room.name} is already taken — the people in it must leave first.`)
        }
        run(
          'UPDATE rooms SET status = ?, occupied_since = ?, version = version + 1 WHERE id = ?',
          'occupied',
          room.occupied_since || today(),
          room.id,
        )
      }
      run(
        'UPDATE reservations SET status = ?, moved_in_on = ?, version = version + 1 WHERE id = ?',
        'moved_in',
        now(),
        booking.id,
      )
    })

    recordAudit(req, 'booking.moveIn', `${booking.guest_name || 'Someone'} moved in`, {
      entity: 'reservations',
      entityId: booking.id,
    })
    res.json({ ok: true })
  }),
)

/**
 * Bookings run out on their own.
 *
 * Called on every snapshot so a space frees itself without anybody reloading.
 * An open-ended stay has no end instant at all, which is what keeps it out of
 * this entirely.
 */
export const releaseExpiredStays = (req) => {
  const live = all(
    `SELECT * FROM reservations
      WHERE status IN ('moved_in','held','confirmed')
        AND duration_mode != 'open'`,
  )
  const nowMs = Date.now()

  const expired = live.filter((booking) => {
    if (booking.duration_mode === 'hours') {
      if (!booking.expected_move_in) return false
      const start = new Date(`${booking.expected_move_in}T00:00:00`)
      return nowMs >= start.getTime() + (Number(booking.hours) || 0) * 3600_000
    }
    if (!booking.until_date) return false
    // A dated stay runs to the *end* of its until-date.
    return nowMs >= new Date(`${booking.until_date}T00:00:00`).getTime() + 86400_000
  })
  if (expired.length === 0) return false

  transaction(() => {
    for (const booking of expired) {
      const isUnit = booking.scope === 'apartment'
      const table = isUnit ? 'apartments' : 'rooms'
      const spaceId = isUnit ? booking.apartment_id : booking.room_id
      const column = isUnit ? 'apartment_id' : 'room_id'

      const stillHeld = one(
        `SELECT COUNT(*) AS n FROM reservations
          WHERE ${column} = ? AND id != ? AND status IN ('held','confirmed')`,
        spaceId,
        booking.id,
      ).n

      run(
        `UPDATE ${table} SET status = ?, occupied_since = NULL, version = version + 1 WHERE id = ?`,
        stillHeld > 0 ? 'reserved' : 'available',
        spaceId,
      )
      run(
        'UPDATE reservations SET status = ?, ended_on = ?, version = version + 1 WHERE id = ?',
        'ended',
        now(),
        booking.id,
      )
    }
  })

  if (req) {
    recordAudit(req, 'stays.released', `${expired.length} stay(s) ran out and freed their space`)
  }
  return true
}

/* ========================================================================== */
/* Users                                                                      */
/* ========================================================================== */

/** Accounts that can still sign in *and* still manage accounts. */
const activeAdmins = () =>
  all("SELECT id FROM users WHERE role = 'admin' AND status = 'active'")

/**
 * Refuses any change that would leave nobody able to manage accounts.
 *
 * Deleting your own account was already blocked; demoting it was not. One owner
 * setting their own role to "Can look only" locked the app with no way back.
 */
const guardLastAdmin = (id, patch) => {
  const admins = activeAdmins()
  if (!(admins.length === 1 && admins[0].id === id)) return

  const losesRole = patch.role !== undefined && patch.role !== 'admin'
  const losesAccess = patch.status !== undefined && patch.status !== 'active'
  if (losesRole || losesAccess) {
    throw badRequest(
      'This is the only owner who can still sign in. Give somebody else owner access first.',
    )
  }
}

const ROLES = ['admin', 'manager', 'staff', 'viewer']

router.post(
  '/users',
  handle(async (req, res) => {
    demand(req, 'users')
    const body = req.body ?? {}
    const password = String(body.password ?? '')
    if (password.length < 8) throw badRequest('Pick a password with at least 8 characters.')

    const email = str(body.email, 'Email', { required: true }).toLowerCase()
    if (one('SELECT id FROM users WHERE email = ? COLLATE NOCASE', email)) {
      throw badRequest('That email already has an account.')
    }

    const { hash, salt } = await hashPassword(password)
    const id = uid('usr')
    run(
      `INSERT INTO users (id, name, email, phone, role, status, password_hash, password_salt, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      str(body.name, 'Name', { required: true, max: 120 }),
      email,
      str(body.phone, 'Phone', { max: 40 }),
      oneOf(body.role ?? 'staff', ROLES, 'Role'),
      oneOf(body.status ?? 'active', ['active', 'inactive'], 'Status'),
      hash,
      salt,
      now(),
    )

    const row = one('SELECT * FROM users WHERE id = ?', id)
    recordAudit(req, 'user.create', `Added ${row.name} as ${row.role}`, {
      entity: 'users',
      entityId: id,
    })
    res.status(201).json(strip(rowToJson(row)))
  }),
)

router.patch(
  '/users/:id',
  handle(async (req, res) => {
    demand(req, 'users')
    const { id } = req.params
    checkVersion('users', id, req.body?.version)

    const body = req.body ?? {}
    guardLastAdmin(id, body)

    const patch = pick(body, ['name', 'email', 'phone', 'role', 'status'])
    if (patch.role !== undefined) oneOf(patch.role, ROLES, 'Role')
    if (patch.status !== undefined) oneOf(patch.status, ['active', 'inactive'], 'Status')
    if (patch.email !== undefined) {
      patch.email = str(patch.email, 'Email', { required: true }).toLowerCase()
      const clash = one('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?', patch.email, id)
      if (clash) throw badRequest('That email already has an account.')
    }

    if (body.password) {
      if (String(body.password).length < 8) {
        throw badRequest('Pick a password with at least 8 characters.')
      }
      const { hash, salt } = await hashPassword(body.password)
      patch.password_hash = hash
      patch.password_salt = salt
    }
    if (Object.keys(patch).length === 0) throw badRequest('Nothing to change.')

    const { sql, values } = setClause(patch)
    run(`UPDATE users SET ${sql} WHERE id = ?`, ...values, id)

    /*
     * A password change, a demotion or a deactivation must take effect now, not
     * whenever the old cookie happens to expire.
     */
    if (body.password || patch.role !== undefined || patch.status !== undefined) {
      destroyUserSessions(id)
    }

    const row = one('SELECT * FROM users WHERE id = ?', id)
    recordAudit(req, 'user.update', `Changed ${row.name}`, { entity: 'users', entityId: id })
    res.json(strip(rowToJson(row)))
  }),
)

router.delete(
  '/users/:id',
  handle(async (req, res) => {
    demand(req, 'users')
    const { id } = req.params
    if (req.user.id === id) throw badRequest('You cannot remove the account you are signed in with.')

    const row = one('SELECT * FROM users WHERE id = ?', id)
    if (!row) throw notFound()
    guardLastAdmin(id, { role: 'removed' })

    run('DELETE FROM users WHERE id = ?', id)
    recordAudit(req, 'user.remove', `Removed ${row.name}`, { entity: 'users', entityId: id })
    res.json({ ok: true })
  }),
)

/* ========================================================================== */
/* Backup                                                                     */
/* ========================================================================== */

export const BACKUP_VERSION = 2

const TABLES = ['users', 'floors', 'apartments', 'rooms', 'notices', 'reservations', 'payments', 'audit']

export const buildBackup = () => ({
  app: 'estate',
  version: BACKUP_VERSION,
  exportedAt: now(),
  data: Object.fromEntries(
    TABLES.map((table) => [
      table,
      // Salted hashes travel so a restore still lets people sign in; a plaintext
      // password never would have.
      rowsToJson(all(`SELECT * FROM ${table}`)),
    ]),
  ),
})

router.get(
  '/backup',
  handle(async (req, res) => {
    demand(req, 'data')
    recordAudit(req, 'data.backup', 'Downloaded a backup')
    res.json(buildBackup())
  }),
)

router.post(
  '/restore',
  handle(async (req, res) => {
    demand(req, 'data')
    const backup = req.body
    if (!backup || backup.app !== 'estate') throw badRequest('That file is not an Estate backup.')
    if (Number(backup.version) > BACKUP_VERSION) {
      throw badRequest('That backup was made by a newer version of Estate.')
    }
    if (!backup.data || typeof backup.data !== 'object') throw badRequest('That backup has no data in it.')

    for (const table of TABLES) {
      if (table in backup.data && !Array.isArray(backup.data[table])) {
        throw badRequest(`That backup is damaged: ${table} is not a list.`)
      }
    }

    // All or nothing: a damaged file cannot leave half the tables replaced.
    transaction(() => {
      run('PRAGMA defer_foreign_keys = ON')
      for (const table of [...TABLES].reverse()) run(`DELETE FROM ${table}`)
      for (const table of TABLES) insertRows(table, backup.data[table] ?? [])
    })

    recordAudit(req, 'data.restore', `Restored from a backup made ${backup.exportedAt ?? 'at an unknown time'}`)
    res.json({ ok: true })
  }),
)

const toSnake = (key) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

const insertRows = (table, rows) => {
  if (rows.length === 0) return
  const columns = new Set(all(`PRAGMA table_info(${table})`).map((c) => c.name))
  for (const row of rows) {
    const entries = Object.entries(row)
      .map(([key, value]) => [toSnake(key), value])
      .filter(([key]) => columns.has(key))
    if (entries.length === 0) continue
    run(
      `INSERT OR REPLACE INTO ${table} (${entries.map(([k]) => k).join(', ')})
       VALUES (${entries.map(() => '?').join(', ')})`,
      ...entries.map(([, value]) => value),
    )
  }
}

/* ========================================================================== */
/* One-time import from a browser that still holds data                       */
/* ========================================================================== */

router.post(
  '/import/browser',
  handle(async (req, res) => {
    demand(req, 'data')
    const incoming = req.body?.data ?? {}

    const counts = { floors: 0, apartments: 0, rooms: 0, notices: 0, reservations: 0, payments: 0 }

    transaction(() => {
      for (const floor of incoming.floors ?? []) {
        run(
          `INSERT OR IGNORE INTO floors (id, number, label, notes, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          floor.id, Number(floor.number) || 0, floor.label ?? '', floor.notes ?? '',
          floor.createdAt ?? now(),
        )
        counts.floors += 1
      }
      for (const unit of incoming.apartments ?? []) {
        run(
          `INSERT OR IGNORE INTO apartments (id, floor_id, number, type, price, status, occupied_since, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          unit.id, unit.floorId, String(unit.number ?? ''), unit.type ?? '1br',
          // The browser stored whole currency units; the server keeps minor ones.
          Math.round((Number(unit.price) || 0) * 100),
          VACANCY.includes(unit.status) ? unit.status : 'available',
          unit.occupiedSince ?? null, unit.notes ?? '', unit.createdAt ?? now(),
        )
        counts.apartments += 1
      }
      for (const room of incoming.rooms ?? []) {
        run(
          `INSERT OR IGNORE INTO rooms (id, floor_id, name, type, capacity, price, status, occupied_since, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          room.id, room.floorId, room.name ?? 'Room', room.type ?? 'bedroom',
          Number(room.capacity) || 0, Math.round((Number(room.price) || 0) * 100),
          VACANCY.includes(room.status) ? room.status : 'available',
          room.occupiedSince ?? null, room.notes ?? '', room.createdAt ?? now(),
        )
        counts.rooms += 1
      }
      for (const notice of incoming.notices ?? []) {
        run(
          `INSERT OR IGNORE INTO notices (id, room_id, occupant_name, phone, notice_date, move_out_date, status, moved_out_on, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          notice.id, notice.roomId, notice.occupantName ?? '', notice.phone ?? '',
          notice.noticeDate ?? '', notice.moveOutDate ?? '', notice.status ?? 'active',
          notice.movedOutOn ?? null, notice.notes ?? '', notice.createdAt ?? now(),
        )
        counts.notices += 1
      }
      for (const booking of incoming.reservations ?? []) {
        run(
          `INSERT OR IGNORE INTO reservations (id, scope, room_id, apartment_id, guest_name, phone,
             expected_move_in, duration_mode, until_date, hours, total_amount, paid_amount, status, moved_in_on, ended_on, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          booking.id, booking.scope === 'apartment' ? 'apartment' : 'room',
          booking.scope === 'apartment' ? null : booking.roomId,
          booking.scope === 'apartment' ? booking.apartmentId : null,
          booking.guestName ?? '', booking.phone ?? '', booking.expectedMoveIn ?? '',
          ['until', 'open', 'hours'].includes(booking.durationMode) ? booking.durationMode : 'until',
          booking.untilDate ?? '', Number(booking.hours) || 0,
          Math.round((Number(booking.totalAmount ?? booking.advanceAmount) || 0) * 100),
          Math.round((Number(booking.paidAmount) || 0) * 100),
          booking.status ?? 'held', booking.movedInOn ?? null, booking.endedOn ?? null,
          booking.notes ?? '', booking.createdAt ?? now(),
        )
        counts.reservations += 1
      }
      for (const pay of incoming.payments ?? []) {
        const amount = Math.round((Number(pay.amount) || 0) * 100)
        if (amount <= 0) continue
        const kind = pay.kind === 'deposit' ? 'deposit' : 'rent'
        run(
          `INSERT OR IGNORE INTO payments (id, scope, kind, room_id, apartment_id, occupant_name, amount, paid_on, period, note, created_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          pay.id, pay.apartmentId ? 'apartment' : 'room', kind,
          pay.apartmentId ? null : pay.roomId, pay.apartmentId ?? null,
          pay.occupantName ?? '', amount, pay.paidOn ?? today(),
          kind === 'deposit' ? null : pay.period ?? String(pay.paidOn ?? today()).slice(0, 7),
          pay.note ?? '', pay.createdAt ?? now(), req.user.id,
        )
        counts.payments += 1
      }
    })

    recordAudit(
      req,
      'data.import',
      `Imported from a browser: ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')}`,
    )
    res.json({ ok: true, counts })
  }),
)
