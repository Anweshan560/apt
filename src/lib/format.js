import { CURRENCY, isOpenEnded } from './constants'

/* -------------------------------------------------------------------------- */
/* Dates                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Dates are stored as plain `YYYY-MM-DD` strings — a move-out date is a
 * calendar day, not an instant — so they are parsed at local midnight to keep
 * "days remaining" from drifting across time zones.
 */
export const parseDate = (value) => {
  if (!value) return null
  const [year, month, day] = String(value).split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day)
}

export const startOfToday = () => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export const toDateInput = (date = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * The calendar day an instant falls on, as `YYYY-MM-DD`.
 *
 * Payments are stamped with a full ISO timestamp but compared by day, and in
 * the local timezone — "paid today" has to mean the day the person marking it
 * was looking at. In that format a plain string compare is also a date
 * compare, which is what the range filters lean on.
 */
export const toDayKey = (value) => {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? null : toDateInput(date)
}

/** `YYYY-MM-DD` for the day `count` days before today. */
export const daysBack = (count) => {
  const today = startOfToday()
  return toDateInput(new Date(today.getTime() - count * 86400000))
}

/* -------------------------------------------------------------------------- */
/* Rent periods                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Rent is owed by the month, so a period is just `YYYY-MM`.
 *
 * Like the day keys above, this sorts as a date, which is what lets the
 * "which months are still owed" walk be plain string comparison.
 */
export const periodOf = (value) => {
  const day = typeof value === 'string' && /^\d{4}-\d{2}/.test(value) ? value : toDayKey(value)
  return day ? day.slice(0, 7) : null
}

/** The month we are in now. */
export const currentPeriod = () => toDateInput().slice(0, 7)

/** "August 2026" — a period spelled out. */
export const periodLabel = (period) => {
  if (!period) return '—'
  const [year, month] = period.split('-').map(Number)
  if (!year || !month) return period
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })
}

/** The month after `period`. */
export const nextPeriod = (period) => {
  const [year, month] = period.split('-').map(Number)
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, '0')}`
}

/**
 * Every month from `from` up to and including `to`, oldest first.
 *
 * Capped at 120 entries: a stay running longer than a decade is a data error,
 * and an unbounded loop over a bad date would hang the render.
 */
export const periodsBetween = (from, to) => {
  if (!from || !to || from > to) return []
  const out = []
  let cursor = from
  while (cursor <= to && out.length < 120) {
    out.push(cursor)
    cursor = nextPeriod(cursor)
  }
  return out
}

/** `YYYY-MM-DD` for the first day of the month today falls in. */
export const startOfThisMonth = () => {
  const today = startOfToday()
  return toDateInput(new Date(today.getFullYear(), today.getMonth(), 1))
}

/** Calendar days from today to `value`. Negative means the day has passed. */
export const daysUntil = (value) => {
  const date = parseDate(value)
  if (!date) return null
  return Math.round((date - startOfToday()) / 86400000)
}

export const formatDate = (value) => {
  const date = parseDate(value) ?? (value ? new Date(value) : null)
  if (!date || Number.isNaN(date.valueOf())) return '—'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** "in 12 days", "tomorrow", "today", "3 days ago" — for a countdown column. */
export const describeDays = (days) => {
  if (days === null || days === undefined) return '—'
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  if (days > 1) return `in ${days} days`
  return `${Math.abs(days)} days ago`
}

/**
 * Urgency tone for a countdown, shared by the notice and reservation views:
 * past due is red, within a week is amber, further out is calm.
 */
export const urgencyTone = (days) => {
  if (days === null || days === undefined) return 'default'
  if (days < 0) return 'danger'
  if (days <= 7) return 'warning'
  if (days <= 30) return 'accent'
  return 'success'
}

/* -------------------------------------------------------------------------- */
/* Money                                                                       */
/* -------------------------------------------------------------------------- */

/** Whole minor units in, a decimal only at the moment a person reads it. */
export const MINOR_UNITS = 100

export const toMajor = (minor) => (Number(minor) || 0) / MINOR_UNITS
export const toMinor = (major) => Math.round((Number(major) || 0) * MINOR_UNITS)

/**
 * Money is held and sent as whole minor units — paisa, cents — because floats
 * cannot represent a tenth exactly and rent gets added up. This is the one
 * place a decimal point appears.
 */
export const formatMoney = (minor) =>
  new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: CURRENCY,
    // Whole-unit rents are the norm here, so cents show only when there are any.
    minimumFractionDigits: Number(minor) % MINOR_UNITS === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(toMajor(minor))

/**
 * The agreed total for a booking. Records written before bookings carried a
 * total kept the figure in `advanceAmount`, so fall back to it.
 */
export const totalOf = (booking = {}) =>
  Number(booking.totalAmount ?? booking.advanceAmount ?? 0) || 0

export const paidOf = (booking = {}) => Number(booking.paidAmount) || 0

/** What is still owed after the advance. */
export const balanceOf = (booking = {}) => Math.max(totalOf(booking) - paidOf(booking), 0)

/** Payment state derived from the agreed total and what has been paid. */
export const paymentStateOf = (booking) => {
  const total = totalOf(booking)
  const paid = paidOf(booking)
  if (total === 0) return 'none'
  if (paid <= 0) return 'unpaid'
  if (paid >= total) return 'paid'
  return 'partial'
}

/* -------------------------------------------------------------------------- */
/* Stay length                                                                 */
/* -------------------------------------------------------------------------- */

/** "until 3 Sep 2026" or "12 hours" — how long the room is taken for. */
export const stayLabel = (booking = {}) => {
  if (isOpenEnded(booking)) return 'until further notice'
  if (booking.durationMode === 'hours') {
    const hours = Number(booking.hours) || 0
    return hours === 1 ? '1 hour' : `${hours} hours`
  }
  if (booking.untilDate) return `until ${formatDate(booking.untilDate)}`
  return 'until further notice'
}

/** How many days the stay runs for. Null for an hours or open-ended booking. */
export const stayDays = (booking = {}) => {
  if (isOpenEnded(booking) || booking.durationMode === 'hours') return null
  const start = parseDate(booking.expectedMoveIn)
  const end = parseDate(booking.untilDate)
  if (!start || !end) return null
  return Math.max(Math.round((end - start) / 86400000), 0)
}

/** "0" reads better as "Ground" once it is on screen. */
export const floorName = (floor) =>
  floor?.label?.trim() || (floor?.number === 0 ? 'Ground floor' : `Floor ${floor?.number}`)

/** "180 days" or "8 hours" — how long the room is taken for, in one phrase. */
export const occupancyLabel = (booking = {}) => {
  if (isOpenEnded(booking)) return 'no end date'
  if (booking.durationMode === 'hours') {
    const hours = Number(booking.hours) || 0
    return hours === 1 ? '1 hour' : `${hours} hours`
  }
  const days = stayDays(booking)
  if (days === null) return 'no end date'
  return days === 1 ? '1 day' : `${days} days`
}

/** The day the stay ends, for an hours booking rounded up to its last day. */
export const stayEndsOn = (booking = {}) => {
  if (isOpenEnded(booking)) return null
  if (booking.durationMode === 'hours') {
    const start = parseDate(booking.expectedMoveIn)
    if (!start) return null
    const end = new Date(start.getTime() + (Number(booking.hours) || 0) * 3600000)
    return toDateInput(end)
  }
  return booking.untilDate || null
}

/**
 * The instant a stay is over.
 *
 * An hours booking ends that many hours after the move-in day begins. A dated
 * booking runs to the *end* of its until-date — the same convention the notice
 * countdown uses, where the day itself still counts as remaining — so the
 * space frees the morning after. An open-ended stay has no such instant at
 * all, which is what keeps the sweep in `releaseExpiredStays` off it.
 */
export const stayEndsAt = (booking = {}) => {
  if (isOpenEnded(booking)) return null
  const start = parseDate(booking.expectedMoveIn)
  if (booking.durationMode === 'hours') {
    if (!start) return null
    return new Date(start.getTime() + (Number(booking.hours) || 0) * 3600000)
  }
  const until = parseDate(booking.untilDate)
  if (!until) return null
  return new Date(until.getTime() + 86400000)
}

/** Has the booked time run out? Open-ended bookings never have. */
export const hasStayEnded = (booking = {}, at = new Date()) => {
  const end = stayEndsAt(booking)
  return end !== null && at.getTime() >= end.getTime()
}

/** Calendar days until the space frees up. Negative once the stay has run out. */
export const daysUntilFree = (booking = {}) => daysUntil(stayEndsOn(booking))
