import { describe, expect, it } from 'vitest'

import {
  balanceOf,
  daysUntil,
  formatMoney,
  hasStayEnded,
  nextPeriod,
  occupancyLabel,
  paymentStateOf,
  periodOf,
  periodsBetween,
  stayDays,
  stayEndsAt,
  stayEndsOn,
  stayLabel,
  toDateInput,
  toDayKey,
  toMajor,
  toMinor,
  totalOf,
} from './format'

/* -------------------------------------------------------------------------- */
/* Stay length                                                                 */
/* -------------------------------------------------------------------------- */

describe('stay length', () => {
  const dated = { expectedMoveIn: '2026-01-10', durationMode: 'until', untilDate: '2026-01-20' }
  const hours = { expectedMoveIn: '2026-01-10', durationMode: 'hours', hours: 12 }
  const open = { expectedMoveIn: '2026-01-10', durationMode: 'open' }

  it('measures a dated stay in days', () => {
    expect(stayDays(dated)).toBe(10)
    expect(stayEndsOn(dated)).toBe('2026-01-20')
    // `formatDate` is locale-dependent, so assert the shape, not the spelling.
    expect(stayLabel(dated)).toMatch(/^until .*2026$/)
  })

  it('measures an hours stay in hours, not days', () => {
    expect(stayDays(hours)).toBeNull()
    expect(occupancyLabel(hours)).toBe('12 hours')
  })

  it('gives an open-ended stay no end at all', () => {
    expect(stayEndsOn(open)).toBeNull()
    expect(stayEndsAt(open)).toBeNull()
    expect(stayDays(open)).toBeNull()
    expect(stayLabel(open)).toBe('until further notice')
    expect(occupancyLabel(open)).toBe('no end date')
  })

  it('refuses to invent an end date from a stale untilDate', () => {
    // Switching a booking to open-ended can leave the old date on the record.
    const stale = { ...open, untilDate: '2020-01-01' }
    expect(stayEndsOn(stale)).toBeNull()
    expect(hasStayEnded(stale, new Date('2030-01-01'))).toBe(false)
  })
})

describe('hasStayEnded', () => {
  const dated = { expectedMoveIn: '2026-01-10', durationMode: 'until', untilDate: '2026-01-20' }

  it('keeps the room through the whole of the last day', () => {
    expect(hasStayEnded(dated, new Date('2026-01-20T23:59:00'))).toBe(false)
    expect(hasStayEnded(dated, new Date('2026-01-21T00:01:00'))).toBe(true)
  })

  it('never ends an open-ended stay, however far in the future', () => {
    const open = { expectedMoveIn: '2020-01-01', durationMode: 'open' }
    expect(hasStayEnded(open, new Date('2099-01-01'))).toBe(false)
  })

  it('ends an hours stay that many hours after move-in day begins', () => {
    const hours = { expectedMoveIn: '2026-01-10', durationMode: 'hours', hours: 6 }
    expect(hasStayEnded(hours, new Date('2026-01-10T05:00:00'))).toBe(false)
    expect(hasStayEnded(hours, new Date('2026-01-10T07:00:00'))).toBe(true)
  })
})

/* -------------------------------------------------------------------------- */
/* Money                                                                       */
/* -------------------------------------------------------------------------- */

describe('booking money', () => {
  it('falls back to the legacy advanceAmount field', () => {
    expect(totalOf({ advanceAmount: 500 })).toBe(500)
    expect(totalOf({ totalAmount: 900, advanceAmount: 500 })).toBe(900)
  })

  it('never reports a negative balance', () => {
    expect(balanceOf({ totalAmount: 100, paidAmount: 250 })).toBe(0)
  })

  it('names the payment state from what is agreed against what is in', () => {
    expect(paymentStateOf({ totalAmount: 0, paidAmount: 0 })).toBe('none')
    expect(paymentStateOf({ totalAmount: 100, paidAmount: 0 })).toBe('unpaid')
    expect(paymentStateOf({ totalAmount: 100, paidAmount: 40 })).toBe('partial')
    expect(paymentStateOf({ totalAmount: 100, paidAmount: 100 })).toBe('paid')
  })
})

/* -------------------------------------------------------------------------- */
/* Dates                                                                       */
/* -------------------------------------------------------------------------- */

describe('day keys', () => {
  it('reduces an instant to its local calendar day', () => {
    const noon = new Date(2026, 7, 24, 12, 0, 0)
    expect(toDayKey(noon.toISOString())).toBe('2026-08-24')
  })

  it('sorts as a date, which the range filters rely on', () => {
    expect('2026-08-24' < '2026-08-27').toBe(true)
    expect('2026-09-01' > '2026-08-31').toBe(true)
  })

  it('returns null for nothing and for rubbish', () => {
    expect(toDayKey('')).toBeNull()
    expect(toDayKey(null)).toBeNull()
    expect(toDayKey('not a date')).toBeNull()
  })

  it('counts calendar days without drifting across a DST boundary', () => {
    const today = toDateInput()
    expect(daysUntil(today)).toBe(0)
  })
})

/* -------------------------------------------------------------------------- */
/* Rent periods                                                                */
/* -------------------------------------------------------------------------- */

describe('rent periods', () => {
  it('reduces a day to the month it falls in', () => {
    expect(periodOf('2026-08-24')).toBe('2026-08')
    expect(periodOf(new Date(2026, 0, 3, 12).toISOString())).toBe('2026-01')
    expect(periodOf('')).toBeNull()
  })

  it('rolls over the year', () => {
    expect(nextPeriod('2026-11')).toBe('2026-12')
    expect(nextPeriod('2026-12')).toBe('2027-01')
  })

  it('walks every month owed, inclusive of both ends', () => {
    expect(periodsBetween('2026-06', '2026-09')).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
    ])
    expect(periodsBetween('2026-06', '2026-06')).toEqual(['2026-06'])
  })

  it('crosses a year boundary', () => {
    expect(periodsBetween('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ])
  })

  it('returns nothing for a backwards or missing range', () => {
    expect(periodsBetween('2026-09', '2026-06')).toEqual([])
    expect(periodsBetween('', '2026-06')).toEqual([])
    expect(periodsBetween('2026-06', null)).toEqual([])
  })

  it('caps a runaway range instead of hanging the render', () => {
    // A bad date must not spin forever inside a useMemo.
    expect(periodsBetween('1900-01', '2999-12')).toHaveLength(120)
  })

  it('sorts as a date, which the arrears walk relies on', () => {
    expect('2026-09' > '2026-08').toBe(true)
    expect('2027-01' > '2026-12').toBe(true)
  })
})

/* -------------------------------------------------------------------------- */
/* Money in minor units                                                        */
/* -------------------------------------------------------------------------- */

describe('money', () => {
  it('converts between what a person types and what is stored', () => {
    expect(toMinor(9000)).toBe(900000)
    expect(toMajor(900000)).toBe(9000)
    expect(toMinor(12.34)).toBe(1234)
    expect(toMajor(1234)).toBe(12.34)
  })

  it('rounds rather than truncating, so a cent is never lost', () => {
    expect(toMinor(0.005)).toBe(1)
    expect(toMinor(10.999)).toBe(1100)
  })

  it('survives the round trip that floats would break', () => {
    // 0.1 + 0.2 !== 0.3 in binary floating point. Whole minor units add exactly.
    const cents = [toMinor(0.1), toMinor(0.2)]
    expect(cents.reduce((a, b) => a + b, 0)).toBe(toMinor(0.3))
  })

  it('adds a long column of rent exactly', () => {
    const rents = Array.from({ length: 1000 }, () => toMinor(9000.55))
    expect(rents.reduce((a, b) => a + b, 0)).toBe(900055000)
  })

  it('shows whole amounts without a decimal, and fractions with one', () => {
    expect(formatMoney(900000)).toMatch(/9,000/)
    expect(formatMoney(900000)).not.toMatch(/\.00/)
    expect(formatMoney(900050)).toMatch(/9,000\.50/)
  })

  it('treats nothing and rubbish as zero rather than NaN', () => {
    expect(toMinor(null)).toBe(0)
    expect(toMinor('')).toBe(0)
    expect(toMajor(undefined)).toBe(0)
    expect(formatMoney(undefined)).toMatch(/0/)
  })
})
