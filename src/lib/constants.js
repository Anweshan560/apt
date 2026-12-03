/** Shared enums, labels and chip colors for the property map and occupancy. */

/** ISO code used to format every amount. Change this one line to re-currency. */
export const CURRENCY = 'NPR'

export const ROLES = [
  { id: 'admin', label: 'Owner', hint: 'Can do everything, including adding people who sign in' },
  { id: 'manager', label: 'Manager', hint: 'Can add and change floors, apartments and rooms' },
  { id: 'staff', label: 'Staff', hint: 'Can only mark a room free, taken or held' },
  { id: 'viewer', label: 'Can look only', hint: 'Can see everything, but change nothing' },
]

export const USER_STATUS = [
  { id: 'active', label: 'Can sign in', color: 'success' },
  { id: 'inactive', label: 'Blocked', color: 'default' },
]

export const APARTMENT_TYPES = [
  { id: 'studio', label: 'Studio' },
  { id: '1br', label: '1 bedroom' },
  { id: '2br', label: '2 bedrooms' },
  { id: '3br', label: '3 bedrooms' },
  { id: 'shared', label: 'Shared unit' },
  { id: 'penthouse', label: 'Penthouse' },
]

/**
 * Vacancy, in three states: green is free to let, red is full, yellow is
 * spoken for. Rooms and units share the same three so a unit never reads as
 * something a room cannot be.
 */
export const APARTMENT_STATUS = [
  { id: 'available', label: 'Available', color: 'success' },
  { id: 'occupied', label: 'Occupied', color: 'danger' },
  { id: 'reserved', label: 'Reserved', color: 'warning' },
]

export const ROOM_TYPES = [
  { id: 'bedroom', label: 'Bedroom', bookable: true },
  { id: 'bathroom', label: 'Bathroom', bookable: false },
  { id: 'kitchen', label: 'Kitchen', bookable: false },
  { id: 'living', label: 'Living room', bookable: false },
  { id: 'balcony', label: 'Balcony', bookable: false },
  { id: 'storage', label: 'Storage', bookable: false },
]

export const ROOM_STATUS = [
  { id: 'available', label: 'Available', color: 'success' },
  { id: 'occupied', label: 'Occupied', color: 'danger' },
  { id: 'reserved', label: 'Reserved', color: 'warning' },
]

/* -------------------------------------------------------------------------- */
/* Phase 2 — notice & advance                                                  */
/* -------------------------------------------------------------------------- */

export const NOTICE_STATUS = [
  { id: 'active', label: 'Leaving soon', color: 'warning' },
  { id: 'completed', label: 'Has left', color: 'success' },
  { id: 'cancelled', label: 'Not leaving after all', color: 'default' },
]

export const RESERVATION_STATUS = [
  { id: 'held', label: 'Asked for it', color: 'warning' },
  { id: 'confirmed', label: 'Sure they are coming', color: 'accent' },
  { id: 'moved_in', label: 'Staying now', color: 'success' },
  { id: 'ended', label: 'Stay finished', color: 'default' },
  { id: 'cancelled', label: 'Called it off', color: 'default' },
]

/** Worked out from what they agreed to pay against what has come in. */
export const PAYMENT_STATE = [
  { id: 'paid', label: 'Paid it all', color: 'success' },
  { id: 'partial', label: 'Paid some of it', color: 'warning' },
  { id: 'unpaid', label: 'Paid nothing yet', color: 'danger' },
  { id: 'none', label: 'No money agreed', color: 'default' },
]

/**
 * What a payment was for.
 *
 * A deposit is money held, not money earned: it settles no month and is
 * expected back at the end. Keeping it on the same ledger means it is not lost,
 * while keeping it out of the rent arithmetic means a deposit can never make a
 * month look paid.
 */
export const PAYMENT_KINDS = [
  { id: 'rent', label: 'Rent', color: 'success' },
  { id: 'deposit', label: 'Deposit held', color: 'accent' },
]

/**
 * Windows to look at rent payments through. "Between two dates" opens a pair
 * of date fields; the rest are worked out from today.
 */
export const RENT_PERIODS = [
  { id: 'all', label: 'Paid any time' },
  { id: 'today', label: 'Paid today' },
  { id: '7d', label: 'Paid in the last 7 days' },
  { id: 'month', label: 'Paid this month' },
  { id: '30d', label: 'Paid in the last 30 days' },
  { id: 'custom', label: 'Paid between two dates' },
]

/**
 * Rent on a room that is taken. Two states on purpose: either the money has
 * come in or it has not. Part-payments belong to a booking's advance, which
 * `PAYMENT_STATE` above describes.
 */
export const RENT_STATUS = [
  { id: 'paid', label: 'Rent paid', color: 'success' },
  { id: 'part', label: 'Part paid', color: 'warning' },
  { id: 'unpaid', label: 'Not paid yet', color: 'danger' },
]

/** How long a booking runs for. */
export const DURATION_MODES = [
  { id: 'until', label: 'Until a certain day', hint: 'For stays of days, weeks or months' },
  {
    id: 'open',
    label: 'Until further notice',
    hint: 'No end date — it stays taken until you free it yourself',
  },
  { id: 'hours', label: 'For a few hours', hint: 'For short stays on the same day' },
]

/**
 * A stay with no agreed end. It never runs out on its own, so the room or
 * apartment stays taken until somebody frees it by hand.
 */
export const isOpenEnded = (booking = {}) => booking.durationMode === 'open'

/** A booking covers one room, or a whole apartment. */
export const BOOKING_SCOPES = [
  { id: 'room', label: 'One room' },
  { id: 'apartment', label: 'A whole apartment' },
]

/** Still going on, as opposed to finished with. */
export const isNoticeOpen = (notice) => notice.status === 'active'
export const isReservationOpen = (reservation) =>
  reservation.status === 'held' || reservation.status === 'confirmed'

/** Look up a label from one of the option lists above. */
export const labelOf = (options, id) => options.find((o) => o.id === id)?.label ?? id ?? '—'

/** Look up the chip color from one of the option lists above. */
export const colorOf = (options, id) => options.find((o) => o.id === id)?.color ?? 'default'
