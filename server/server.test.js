/**
 * Server tests.
 *
 * These cover the promises the browser build could not keep: that a role is
 * enforced where the user cannot reach it, that money is exact, that a stale
 * write is refused, and that the ledger cannot be quietly erased.
 *
 * Each test gets its own in-memory database, so nothing leaks between them.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from './app.js'
import { close, one, open, run } from './db.js'
import { seed } from './seed.js'

let server
let base

const listen = () =>
  new Promise((resolve) => {
    server = createApp({ serveClient: false }).listen(0, () => {
      base = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })

beforeEach(async () => {
  close()
  open(':memory:')
  await seed()
  await listen()
})

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve))
  close()
})

/** A tiny client that keeps its cookie, like a browser would. */
const client = () => {
  let cookie = ''
  const call = async (method, path, body) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const setCookie = response.headers.getSetCookie?.()[0]
    if (setCookie) cookie = setCookie.split(';')[0]
    const text = await response.text()
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { status: response.status, body: json, raw: response }
  }
  return {
    get: (p) => call('GET', p),
    post: (p, b) => call('POST', p, b ?? {}),
    patch: (p, b) => call('PATCH', p, b ?? {}),
    del: (p) => call('DELETE', p),
    login: async (email, password) => call('POST', '/api/auth/login', { email, password }),
  }
}

const asOwner = async () => {
  const c = client()
  await c.login('admin@estate.app', 'admin123')
  return c
}
const asStaff = async () => {
  const c = client()
  await c.login('staff@estate.app', 'staff123')
  return c
}

/* ========================================================================== */

describe('authentication', () => {
  it('refuses everything to somebody not signed in', async () => {
    const c = client()
    expect((await c.get('/api/state')).status).toBe(401)
    expect((await c.post('/api/rooms', { name: 'X' })).status).toBe(401)
    expect((await c.get('/api/backup')).status).toBe(401)
  })

  it('accepts the right password and refuses the wrong one', async () => {
    const c = client()
    expect((await c.login('admin@estate.app', 'admin123')).status).toBe(200)
    expect((await client().login('admin@estate.app', 'nope')).status).toBe(401)
  })

  it('never sends a password hash to the client', async () => {
    const c = await asOwner()
    const { body } = await c.get('/api/state')
    const text = JSON.stringify(body.users)
    expect(text).not.toMatch(/scrypt\$/)
    expect(text).not.toMatch(/passwordHash/)
    expect(text).not.toMatch(/admin123/)
  })

  it('puts the session in an HttpOnly cookie', async () => {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@estate.app', password: 'admin123' }),
    })
    const cookie = response.headers.getSetCookie()[0]
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
  })

  it('stops guessing after a run of failures', async () => {
    const c = client()
    for (let i = 0; i < 8; i += 1) await c.login('admin@estate.app', 'wrong')
    // Even the correct password is refused while the lockout holds.
    expect((await c.login('admin@estate.app', 'admin123')).status).toBe(429)
  })

  it('drops a session the moment the account is deactivated', async () => {
    const owner = await asOwner()
    const staff = await asStaff()
    expect((await staff.get('/api/state')).status).toBe(200)

    const users = (await owner.get('/api/state')).body.users
    const target = users.find((u) => u.role === 'staff')
    await owner.patch(`/api/users/${target.id}`, { status: 'inactive', version: target.version })

    expect((await staff.get('/api/state')).status).toBe(401)
  })
})

/* ========================================================================== */

describe('permissions are enforced by the server', () => {
  it('will not let a client claim a role', async () => {
    const staff = await asStaff()
    // The body is entirely under the caller's control; the role is not.
    const response = await staff.post('/api/users', {
      name: 'Sneaky', email: 'x@x.com', password: 'password1', role: 'admin',
      user: { role: 'admin' }, session: { role: 'admin' },
    })
    expect(response.status).toBe(403)
  })

  it('lets staff move a room status but not reshape the map', async () => {
    const staff = await asStaff()
    const rooms = (await staff.get('/api/state')).body.rooms
    const room = rooms.find((r) => r.status === 'available')

    expect((await staff.patch(`/api/rooms/${room.id}`, { status: 'occupied', version: room.version })).status).toBe(200)
    expect((await staff.patch(`/api/rooms/${room.id}`, { price: 1 })).status).toBe(403)
    expect((await staff.del(`/api/rooms/${room.id}`)).status).toBe(403)
  })

  it('keeps managers out of accounts and backups', async () => {
    const c = client()
    await c.login('manager@estate.app', 'manager123')
    expect((await c.get('/api/backup')).status).toBe(403)
    expect((await c.post('/api/users', { name: 'A', email: 'a@a.com', password: 'password1' })).status).toBe(403)
  })

  it('hides other people from anyone who cannot manage them', async () => {
    const staff = await asStaff()
    expect((await staff.get('/api/state')).body.users).toEqual([])
  })
})

/* ========================================================================== */

describe('the last owner', () => {
  const owners = () =>
    one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'").n

  it('cannot demote, deactivate or delete themselves into a locked-out app', async () => {
    const c = await asOwner()
    const me = (await c.get('/api/state')).body.users.find((u) => u.role === 'admin')
    expect(owners()).toBe(1)

    expect((await c.patch(`/api/users/${me.id}`, { role: 'viewer', version: me.version })).status).toBe(400)
    expect((await c.patch(`/api/users/${me.id}`, { status: 'inactive', version: me.version })).status).toBe(400)
    expect((await c.del(`/api/users/${me.id}`)).status).toBe(400)
    expect(owners()).toBe(1)
  })

  it('may step down once somebody else can manage accounts', async () => {
    const c = await asOwner()
    const me = (await c.get('/api/state')).body.users.find((u) => u.role === 'admin')
    await c.post('/api/users', {
      name: 'Second Owner', email: 'second@estate.app', password: 'password1', role: 'admin',
    })
    expect((await c.patch(`/api/users/${me.id}`, { role: 'viewer', version: me.version })).status).toBe(200)
  })
})

/* ========================================================================== */

describe('optimistic concurrency', () => {
  it('refuses a write built on a stale read', async () => {
    const a = await asOwner()
    const b = await asOwner()

    const room = (await a.get('/api/state')).body.rooms[0]
    expect((await a.patch(`/api/rooms/${room.id}`, { notes: 'first', version: room.version })).status).toBe(200)

    const second = await b.patch(`/api/rooms/${room.id}`, { notes: 'second', version: room.version })
    expect(second.status).toBe(409)
    expect(second.body.code).toBe('STALE_WRITE')
    expect(second.body.currentVersion).toBe(room.version + 1)

    // The first writer's change survived, which is the whole point.
    expect(one('SELECT notes FROM rooms WHERE id = ?', room.id).notes).toBe('first')
  })

  it('allows a write that carries the current version', async () => {
    const c = await asOwner()
    const room = (await c.get('/api/state')).body.rooms[0]
    await c.patch(`/api/rooms/${room.id}`, { notes: 'one', version: room.version })
    const fresh = (await c.get('/api/state')).body.rooms.find((r) => r.id === room.id)
    expect((await c.patch(`/api/rooms/${room.id}`, { notes: 'two', version: fresh.version })).status).toBe(200)
  })
})

/* ========================================================================== */

describe('money', () => {
  const occupiedRoom = async (c) =>
    (await c.get('/api/state')).body.rooms.find((r) => r.status === 'occupied')

  it('is stored and returned as whole minor units', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    // The seed's 9,000 rent is 900,000 paisa.
    expect(Number.isInteger(room.price)).toBe(true)
    expect(room.price % 1).toBe(0)
  })

  it('refuses a fractional amount rather than rounding it silently', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const response = await c.post('/api/payments', {
      roomId: room.id, amount: 10.5, paidOn: new Date().toISOString().slice(0, 10),
    })
    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/whole number/)
  })

  it('refuses a negative or absurd amount', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const day = new Date().toISOString().slice(0, 10)
    expect((await c.post('/api/payments', { roomId: room.id, amount: -100, paidOn: day })).status).toBe(400)
    expect((await c.post('/api/payments', { roomId: room.id, amount: 1e20, paidOn: day })).status).toBe(400)
  })

  it('adds a long column of payments exactly', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const day = new Date().toISOString().slice(0, 10)
    const sum = () =>
      one(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE room_id = ? AND voided_at IS NULL',
        room.id,
      ).total

    // The seed already put money against this room, so measure the delta.
    const before = sum()
    for (let i = 0; i < 50; i += 1) {
      await c.post('/api/payments', { roomId: room.id, amount: 333, paidOn: day })
    }
    // 50 x 333 = 16650, exactly. The same sum in floats drifts.
    expect(sum() - before).toBe(16650)
  })
})

/* ========================================================================== */

describe('the rent ledger', () => {
  const occupiedRoom = async (c) =>
    (await c.get('/api/state')).body.rooms.find((r) => r.status === 'occupied')
  const day = () => new Date().toISOString().slice(0, 10)

  it('cannot be deleted from, only voided', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const { body: payment } = await c.post('/api/payments', {
      roomId: room.id, amount: 100000, paidOn: day(),
    })

    expect((await c.del(`/api/payments/${payment.id}`)).status).toBe(404)
    expect((await c.post(`/api/payments/${payment.id}/void`, { reason: 'twice' })).status).toBe(200)

    // The row is still there, with who and why against it.
    const row = one('SELECT * FROM payments WHERE id = ?', payment.id)
    expect(row).toBeTruthy()
    expect(row.voided_at).toBeTruthy()
    expect(row.void_reason).toBe('twice')
  })

  it('keeps a voided payment out of the running totals', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const { body: payment } = await c.post('/api/payments', {
      roomId: room.id, amount: 100000, paidOn: day(),
    })
    await c.post(`/api/payments/${payment.id}/void`, { reason: 'wrong room' })

    const visible = (await c.get('/api/state')).body.payments.map((p) => p.id)
    expect(visible).not.toContain(payment.id)
  })

  it('survives a turnover with both payments intact', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)

    await c.post('/api/payments', { roomId: room.id, amount: 100000, paidOn: day(), occupantName: 'A' })
    let fresh = (await c.get('/api/state')).body.rooms.find((r) => r.id === room.id)
    await c.patch(`/api/rooms/${room.id}`, { status: 'available', version: fresh.version })

    fresh = (await c.get('/api/state')).body.rooms.find((r) => r.id === room.id)
    expect(fresh.occupiedSince).toBeNull()

    await c.patch(`/api/rooms/${room.id}`, { status: 'occupied', version: fresh.version })
    await c.post('/api/payments', { roomId: room.id, amount: 100000, paidOn: day(), occupantName: 'B' })

    const rows = (await c.get('/api/state')).body.payments.filter((p) => p.roomId === room.id)
    expect(rows.filter((r) => ['A', 'B'].includes(r.occupantName))).toHaveLength(2)
  })

  it('will not take rent for a space nobody is in', async () => {
    const c = await asOwner()
    const free = (await c.get('/api/state')).body.rooms.find((r) => r.status === 'available')
    const response = await c.post('/api/payments', {
      roomId: free.id, amount: 1000, paidOn: day(),
    })
    expect(response.status).toBe(400)
  })

  it('gives a deposit no month to settle', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const { body } = await c.post('/api/payments', {
      roomId: room.id, kind: 'deposit', amount: 2000000, paidOn: day(), period: day().slice(0, 7),
    })
    expect(body.kind).toBe('deposit')
    expect(body.period).toBeNull()
  })

  it('refuses a payment dated in the future', async () => {
    const c = await asOwner()
    const room = await occupiedRoom(c)
    const future = new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
    expect((await c.post('/api/payments', { roomId: room.id, amount: 100, paidOn: future })).status).toBe(400)
  })
})

/* ========================================================================== */

describe('audit trail', () => {
  it('records who did what, from the session and not the request', async () => {
    const c = await asOwner()
    const room = (await c.get('/api/state')).body.rooms.find((r) => r.status === 'occupied')
    await c.post('/api/payments', {
      roomId: room.id, amount: 5000, paidOn: new Date().toISOString().slice(0, 10),
      userName: 'Somebody Else', // ignored: the trail reads the session
    })

    const entry = one("SELECT * FROM audit WHERE action = 'payment.record' ORDER BY at DESC")
    expect(entry.user_name).toBe('Amina Okafor')
    expect(entry.user_role).toBe('admin')
  })
})

/* ========================================================================== */

describe('backup and restore', () => {
  it('round-trips the whole database', async () => {
    const c = await asOwner()
    const { body: backup } = await c.get('/api/backup')
    const roomCount = backup.data.rooms.length
    expect(roomCount).toBeGreaterThan(0)

    run('DELETE FROM rooms')
    expect(one('SELECT COUNT(*) AS n FROM rooms').n).toBe(0)

    expect((await c.post('/api/restore', backup)).status).toBe(200)
    expect(one('SELECT COUNT(*) AS n FROM rooms').n).toBe(roomCount)
  })

  it('refuses anything that is not one of ours, without touching the data', async () => {
    const c = await asOwner()
    const before = one('SELECT COUNT(*) AS n FROM rooms').n
    expect((await c.post('/api/restore', { hello: 'world' })).status).toBe(400)
    expect((await c.post('/api/restore', { app: 'estate', version: 999, data: {} })).status).toBe(400)
    expect((await c.post('/api/restore', { app: 'estate', version: 1, data: { rooms: 'nope' } })).status).toBe(400)
    expect(one('SELECT COUNT(*) AS n FROM rooms').n).toBe(before)
  })
})

/* ========================================================================== */

describe('cross-site protection', () => {
  it('refuses a state-changing request that came from another origin', async () => {
    const c = await asOwner()
    const cookie = (await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@estate.app', password: 'admin123' }),
    }).then((r) => r.headers.getSetCookie()[0])).split(';')[0]

    const response = await fetch(`${base}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'https://evil.example' },
      body: JSON.stringify({ name: 'From another site' }),
    })
    expect(response.status).toBe(403)
    expect(c).toBeTruthy()
  })
})
