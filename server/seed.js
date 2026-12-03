/**
 * First-run data.
 *
 * Only ever runs against an empty database, so it cannot overwrite a real
 * property. The demo accounts exist for the same reason they always did — so
 * somebody can open the app and see it working — but the owner password comes
 * from the environment in production, because a published default password is
 * not a demo, it is a way in.
 */

import { hashPassword } from './auth.js'
import { one, run, transaction } from './db.js'
import { now, toMinor, uid } from './core.js'

const dayOffset = (days) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

const DEMO_USERS = [
  { id: 'usr_admin', name: 'Amina Okafor', email: 'admin@estate.app', role: 'admin', password: 'admin123' },
  { id: 'usr_manager', name: 'Daniel Mwangi', email: 'manager@estate.app', role: 'manager', password: 'manager123' },
  { id: 'usr_staff', name: 'Grace Njeri', email: 'staff@estate.app', role: 'staff', password: 'staff123' },
]

export const isEmpty = () => (one('SELECT COUNT(*) AS n FROM users').n ?? 0) === 0

export const seed = async ({ demo = true } = {}) => {
  if (!isEmpty()) return false

  const ownerPassword = process.env.ADMIN_PASSWORD
  const production = process.env.NODE_ENV === 'production'

  if (production && !ownerPassword) {
    throw new Error(
      'Refusing to seed in production without ADMIN_PASSWORD set — it would create an owner with a published password.',
    )
  }

  /*
   * Hashing is deliberately slow, so every hash is computed before the
   * transaction opens rather than holding a write lock while it works.
   */
  const accounts = []
  if (production) {
    accounts.push({
      id: uid('usr'),
      name: process.env.ADMIN_NAME ?? 'Owner',
      email: (process.env.ADMIN_EMAIL ?? 'owner@example.com').toLowerCase(),
      role: 'admin',
      ...(await hashPassword(ownerPassword)),
    })
  } else {
    for (const user of DEMO_USERS) {
      accounts.push({ ...user, ...(await hashPassword(ownerPassword ?? user.password)) })
    }
  }

  transaction(() => {
    for (const account of accounts) {
      run(
        `INSERT INTO users (id, name, email, phone, role, status, password_hash, password_salt, created_at)
         VALUES (?, ?, ?, '', ?, 'active', ?, ?, ?)`,
        account.id, account.name, account.email, account.role, account.hash, account.salt, now(),
      )
    }

    if (!demo || production) return

    const floors = [
      { id: 'flr_g', number: 0, label: 'Ground floor' },
      { id: 'flr_1', number: 1, label: '' },
      { id: 'flr_2', number: 2, label: '' },
    ]
    for (const floor of floors) {
      run(
        'INSERT INTO floors (id, number, label, notes, created_at) VALUES (?, ?, ?, ?, ?)',
        floor.id, floor.number, floor.label, '', now(),
      )
    }

    const apartments = [
      ['apt_g01', 'flr_g', 'G01', 'studio', 18000, 'occupied', dayOffset(-40)],
      ['apt_101', 'flr_1', '101', '2br', 32000, 'occupied', dayOffset(-95)],
      ['apt_102', 'flr_1', '102', '1br', 24000, 'reserved', null],
      ['apt_201', 'flr_2', '201', 'shared', 28000, 'occupied', dayOffset(-12)],
      ['apt_202', 'flr_2', '202', '3br', 40000, 'available', null],
    ]
    for (const [id, floorId, number, type, price, status, since] of apartments) {
      run(
        `INSERT INTO apartments (id, floor_id, number, type, price, status, occupied_since, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)`,
        id, floorId, number, type, toMinor(price), status, since, now(),
      )
    }

    const rooms = [
      ['rm_g01_a', 'flr_g', 'Studio room', 'bedroom', 1, 9000, 'occupied', dayOffset(-12)],
      ['rm_g01_b', 'flr_g', 'Bathroom', 'bathroom', 0, 0, 'available', null],
      ['rm_101_a', 'flr_1', 'Master bedroom', 'bedroom', 2, 12000, 'occupied', dayOffset(-40)],
      ['rm_101_b', 'flr_1', 'Bedroom 2', 'bedroom', 1, 8000, 'available', null],
      ['rm_101_c', 'flr_1', 'Living room', 'living', 0, 0, 'available', null],
      ['rm_101_d', 'flr_1', 'Kitchen', 'kitchen', 0, 0, 'available', null],
      ['rm_102_a', 'flr_1', 'Bedroom', 'bedroom', 2, 11000, 'reserved', null],
      ['rm_102_b', 'flr_1', 'Bathroom', 'bathroom', 0, 0, 'available', null],
      ['rm_201_a', 'flr_2', 'Room A', 'bedroom', 2, 10000, 'occupied', dayOffset(-3)],
      ['rm_201_b', 'flr_2', 'Room B', 'bedroom', 2, 10000, 'occupied', dayOffset(-65)],
      ['rm_201_c', 'flr_2', 'Room C', 'bedroom', 1, 9500, 'reserved', null],
      ['rm_202_a', 'flr_2', 'Bedroom 1', 'bedroom', 2, 13000, 'available', null],
      ['rm_202_b', 'flr_2', 'Bedroom 2', 'bedroom', 1, 9000, 'available', null],
      ['rm_202_c', 'flr_2', 'Balcony', 'balcony', 0, 0, 'available', null],
      ['rm_202_d', 'flr_2', 'Storage', 'storage', 0, 0, 'available', null],
    ]
    for (const [id, floorId, name, type, capacity, price, status, since] of rooms) {
      run(
        `INSERT INTO rooms (id, floor_id, name, type, capacity, price, status, occupied_since, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
        id, floorId, name, type, capacity, toMinor(price), status, since, now(),
      )
    }

    const notices = [
      ['ntc_1', 'rm_101_a', 'Peter Njoroge', dayOffset(5)],
      ['ntc_2', 'rm_201_b', 'Sarah Wanjiku', dayOffset(-2)],
      ['ntc_3', 'rm_g01_a', 'Brian Otieno', dayOffset(24)],
    ]
    for (const [id, roomId, name, moveOut] of notices) {
      run(
        `INSERT INTO notices (id, room_id, occupant_name, phone, notice_date, move_out_date, status, notes, created_at)
         VALUES (?, ?, ?, '', ?, ?, 'active', '', ?)`,
        id, roomId, name, dayOffset(-10), moveOut, now(),
      )
    }

    const bookings = [
      ['rsv_1', 'room', 'rm_102_a', null, 'Faith Chebet', dayOffset(9), 'until', dayOffset(190), 11000, 4000, 'held'],
      ['rsv_2', 'room', 'rm_201_c', null, 'Kevin Mutua', dayOffset(3), 'until', dayOffset(95), 9500, 5000, 'confirmed'],
      ['rsv_3', 'apartment', null, 'apt_102', 'Njeri Kamau', dayOffset(14), 'until', dayOffset(380), 72000, 20000, 'confirmed'],
      ['rsv_4', 'room', 'rm_202_a', null, 'Daniel Kiprop', dayOffset(21), 'open', '', 13000, 0, 'held'],
    ]
    for (const [id, scope, roomId, aptId, guest, moveIn, mode, until, total, paid, status] of bookings) {
      run(
        `INSERT INTO reservations (id, scope, room_id, apartment_id, guest_name, phone, expected_move_in,
           duration_mode, until_date, hours, total_amount, paid_amount, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, 0, ?, ?, ?, '', ?)`,
        id, scope, roomId, aptId, guest, moveIn, mode, until, toMinor(total), toMinor(paid), status, now(),
      )
    }

    /*
     * A deliberate turnover: Room A was paid for by a tenant who has since
     * left, and again by the one in it now. Both rows survive, which is the
     * whole reason the ledger is a table and not a flag.
     */
    const payments = [
      ['pay_1', 'rm_g01_a', 'Brian Otieno', 9000, dayOffset(-9)],
      ['pay_2', 'rm_201_a', 'Grace Wambui', 10000, dayOffset(-34)],
      ['pay_3', 'rm_201_a', 'Samuel Kariuki', 10000, dayOffset(-2)],
    ]
    for (const [id, roomId, name, amount, paidOn] of payments) {
      run(
        `INSERT INTO payments (id, scope, kind, room_id, occupant_name, amount, paid_on, period, note, created_at)
         VALUES (?, 'room', 'rent', ?, ?, ?, ?, ?, '', ?)`,
        id, roomId, name, toMinor(amount), paidOn, paidOn.slice(0, 7), now(),
      )
    }
  })

  return true
}
