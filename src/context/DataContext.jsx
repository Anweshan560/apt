import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { useAuth } from './AuthContext'

import * as api from '../lib/api'
import { isNoticeOpen, isReservationOpen } from '../lib/constants'
import {
  balanceOf,
  currentPeriod,
  daysUntil,
  paymentStateOf,
  periodOf,
  periodsBetween,
  stayDays,
  stayEndsOn,
  totalOf,
} from '../lib/format'

const DataContext = createContext(null)

const EMPTY = {
  users: [],
  floors: [],
  apartments: [],
  rooms: [],
  notices: [],
  reservations: [],
  payments: [],
  audit: [],
}

export function DataProvider({ children }) {
  const { user } = useAuth()
  const [data, setData] = useState(EMPTY)
  const [isLoading, setLoading] = useState(true)
  const [isRefreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)

  /*
   * Whether anything has ever arrived. The first read has nothing on screen to
   * protect, so it may show a loading state; every later one is a background
   * revalidation over data the user is already reading.
   */
  const hasLoaded = useRef(false)

  /*
   * `isLoading` used to go true on every call, and this runs on tab focus and
   * on a timer — so coming back to the tab, or simply waiting five minutes,
   * blanked the page to skeletons and rebuilt it. The distinction is between
   * "there is nothing to show yet" and "what you are reading is being checked".
   */
  const refresh = useCallback(async () => {
    if (hasLoaded.current) setRefreshing(true)
    else setLoading(true)
    try {
      setData(await api.fetchAll())
      hasLoaded.current = true
      setError(null)
    } catch (err) {
      /*
       * A signed-out session is AuthContext's problem — it drops us back to the
       * login screen. Anything else is worth saying out loud, because an empty
       * building on screen looks exactly like a building with nothing in it.
       */
      if (!err.isAuth) setError(err)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  // Load on sign-in, and reload when who-we-are changes: roles see different data.
  useEffect(() => {
    if (user) refresh()
    else {
      // Signing out clears the slate, so the next sign-in is a first load again.
      setData(EMPTY)
      hasLoaded.current = false
    }
  }, [user, refresh])

  /*
   * Other people are working in the same data, so what is on screen goes stale
   * on its own. Re-reading when the tab comes back to the front covers the
   * common case cheaply; the version check on every write covers the rest, by
   * refusing a save built on a stale read instead of letting it overwrite.
   */
  useEffect(() => {
    if (!user) return undefined
    const onVisible = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [user, refresh])

  /*
   * Bookings run out on their own, but the sweep that frees a space runs on the
   * server — every client would otherwise race to do the same work. A periodic
   * re-read is all that is needed to see the result.
   */
  useEffect(() => {
    if (!user) return undefined
    const timer = setInterval(refresh, 5 * 60_000)
    return () => clearInterval(timer)
  }, [user, refresh])

  /** Wraps a service call so the local cache is refreshed once it settles. */
  const run = useCallback(async (fn) => {
    const result = await fn()
    setData(await api.fetchAll())
    return result
  }, [])

  const actions = useMemo(() => {
    const bind = (entity) => ({
      create: (payload) => run(() => api.services[entity].create(payload)),
      update: (id, patch) => run(() => api.services[entity].update(id, patch)),
      remove: (id, version) => run(() => api.services[entity].remove(id, version)),
    })

    return {
      users: bind('users'),
      floors: bind('floors'),
      apartments: bind('apartments'),
      rooms: bind('rooms'),
      payments: {
        record: (payload) => run(() => api.recordRentPayment(payload)),
        // Voided, never deleted: the row stays on file with a reason attached.
        void: (id, reason) => run(() => api.voidRentPayment(id, reason)),
      },
      notices: {
        ...bind('notices'),
        completeMoveOut: (id) => run(() => api.completeMoveOut(id)),
      },
      reservations: {
        ...bind('reservations'),
        completeMoveIn: (id) => run(() => api.completeMoveIn(id)),
      },
      describeCascade: api.describeCascade,
      exportData: api.exportData,
      importData: (backup) => run(() => api.importData(backup)),
      importFromBrowser: (payload) => run(() => api.importFromBrowser(payload)),
      refresh,
    }
  }, [run, refresh])

  /* ---------------------------------------------------------------------- */
  /* Derived views.                                                          */
  /*                                                                          */
  /* A floor holds apartments and rooms side by side. They are separate       */
  /* things — a room is not part of an apartment — so a floor counts both,    */
  /* and neither one carries the other's numbers.                            */
  /* ---------------------------------------------------------------------- */

  const derived = useMemo(() => {
    const { floors, apartments, rooms, notices, reservations, payments, audit } = data

    const roomsByFloor = new Map()
    rooms.forEach((r) => {
      const list = roomsByFloor.get(r.floorId) ?? []
      list.push(r)
      roomsByFloor.set(r.floorId, list)
    })

    const apartmentsByFloor = new Map()
    apartments.forEach((a) => {
      const list = apartmentsByFloor.get(a.floorId) ?? []
      list.push(a)
      apartmentsByFloor.set(a.floorId, list)
    })

    /*
     * A whole room is let at a time, so "how full is this floor" counts rooms,
     * not beds. The bed count is kept as a plain fact about the rooms — useful
     * when someone asks how many people a floor can sleep — but nothing is
     * counted up and down as people come and go.
     */
    const floorsWithStats = floors
      .map((f) => {
        const units = apartmentsByFloor.get(f.id) ?? []
        const own = roomsByFloor.get(f.id) ?? []
        return {
          ...f,
          apartmentCount: units.length,
          roomCount: own.length,
          roomsTaken: own.filter((r) => r.status === 'occupied').length,
          roomsFree: own.filter((r) => r.status === 'available').length,
          beds: own.reduce((s, r) => s + (Number(r.capacity) || 0), 0),
        }
      })
      .sort((a, b) => a.number - b.number)

    // Flat lookups so a row can name its parents without re-walking the tree.
    const floorById = new Map(floors.map((f) => [f.id, f]))
    const apartmentById = new Map(apartments.map((a) => [a.id, a]))

    /** The floor an apartment or a room stands on. */
    const floorOf = (row) => floorById.get(row?.floorId)

    /* -------------------------------------------------------------------- */
    /* Phase 2: notices and reservations, joined to the room they concern.    */
    /* -------------------------------------------------------------------- */

    const roomById = new Map(rooms.map((r) => [r.id, r]))

    const noticesWithContext = notices.map((notice) => ({
      ...notice,
      room: roomById.get(notice.roomId),
      daysRemaining: daysUntil(notice.moveOutDate),
      isOpen: isNoticeOpen(notice),
    }))

    const reservationsWithContext = reservations.map((reservation) => {
      const room = roomById.get(reservation.roomId)
      const apartment = apartmentById.get(reservation.apartmentId)
      return {
        ...reservation,
        scope: reservation.scope ?? 'room',
        room,
        apartment,
        daysUntilMoveIn: daysUntil(reservation.expectedMoveIn),
        endsOn: stayEndsOn(reservation),
        daysUntilFree: daysUntil(stayEndsOn(reservation)),
        stayDays: stayDays(reservation),
        total: totalOf(reservation),
        balance: balanceOf(reservation),
        paymentState: paymentStateOf(reservation),
        isOpen: isReservationOpen(reservation),
      }
    })

    // Rooms carry their own open records so the map pages can flag them.
    const openNoticeByRoom = new Map()
    noticesWithContext
      .filter((n) => n.isOpen)
      .forEach((n) => {
        const current = openNoticeByRoom.get(n.roomId)
        if (!current || n.daysRemaining < current.daysRemaining) openNoticeByRoom.set(n.roomId, n)
      })

    const openReservationsByRoom = new Map()
    const openReservationsByApartment = new Map()
    reservationsWithContext
      .filter((r) => r.isOpen)
      .forEach((r) => {
        if (r.scope === 'apartment' && r.apartmentId) {
          const list = openReservationsByApartment.get(r.apartmentId) ?? []
          list.push(r)
          openReservationsByApartment.set(r.apartmentId, list)
          return
        }
        const list = openReservationsByRoom.get(r.roomId) ?? []
        list.push(r)
        openReservationsByRoom.set(r.roomId, list)
      })

    /*
     * Who is in a room right now, or next: someone already moved in beats a
     * confirmed hold, which beats one that is only pencilled in. This is what
     * the room and apartment cards name.
     */
    const bookingRank = (booking) =>
      booking.status === 'moved_in' ? 0 : booking.status === 'confirmed' ? 1 : 2

    const pickCurrent = (list) =>
      [...list].sort(
        (a, b) =>
          bookingRank(a) - bookingRank(b) ||
          (a.daysUntilMoveIn ?? 9e9) - (b.daysUntilMoveIn ?? 9e9),
      )[0]

    const currentBookingByRoom = new Map()
    const currentBookingByApartment = new Map()
    const liveBookings = reservationsWithContext.filter(
      (r) => r.isOpen || r.status === 'moved_in',
    )

    liveBookings.forEach((booking) => {
      const isUnit = booking.scope === 'apartment' && booking.apartmentId
      const target = isUnit ? currentBookingByApartment : currentBookingByRoom
      const key = isUnit ? booking.apartmentId : booking.roomId
      if (!key) return
      const list = target.get(key) ?? []
      list.push(booking)
      target.set(key, list)
    })

    currentBookingByRoom.forEach((list, key) => currentBookingByRoom.set(key, pickCurrent(list)))
    currentBookingByApartment.forEach((list, key) =>
      currentBookingByApartment.set(key, pickCurrent(list)),
    )

    /*
     * Every payment ever taken, newest first, joined to the space it was for.
     *
     * This is deliberately not filtered by occupancy: the ledger has to stay
     * reachable after a space empties, or the money a departed tenant paid
     * becomes invisible even though the record still exists.
     */
    const paymentsWithContext = [...payments]
      .sort(
        (a, b) =>
          String(b.paidOn).localeCompare(String(a.paidOn)) ||
          String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')),
      )
      .map((payment) => {
        const isUnit = payment.scope === 'apartment' || Boolean(payment.apartmentId)
        const space = isUnit
          ? apartmentById.get(payment.apartmentId)
          : roomById.get(payment.roomId)
        return {
          ...payment,
          scope: isUnit ? 'apartment' : 'room',
          space,
          spaceName: space
            ? isUnit
              ? `Apartment ${space.number}`
              : space.name
            : 'A space that has since been deleted',
          floor: space ? floorById.get(space.floorId) : null,
          isCurrentStay: Boolean(space?.occupiedSince && payment.paidOn >= space.occupiedSince),
        }
      })

    const paymentsBySpace = new Map()
    paymentsWithContext.forEach((payment) => {
      const key = payment.apartmentId ?? payment.roomId
      if (!key) return
      const list = paymentsBySpace.get(key) ?? []
      list.push(payment)
      paymentsBySpace.set(key, list)
    })

    const thisMonth = currentPeriod()

    /*
     * The Payments page's rows: one per *taken* space, room or whole apartment.
     *
     * Rent is owed by the month. A space is "paid" when the ledger holds a
     * payment for the month we are in now — not merely at some point in the
     * past, which is what let a tenant of six months read as paid up after
     * settling their first. Every month from the one they moved in to this one
     * is walked, and the ones with nothing against them are what is owed.
     *
     * Anything unpaid sorts to the top: this page is a chase list first.
     */
    const describeRent = (space, scope) => {
      const key = space.id
      const history = paymentsBySpace.get(key) ?? []
      const rentRows = history.filter((pay) => pay.kind !== 'deposit')
      const deposits = history.filter((pay) => pay.kind === 'deposit')
      const since = space.occupiedSince || null
      const price = Number(space.price) || 0

      const startPeriod = since ? periodOf(since) : thisMonth
      const dueMonths = periodsBetween(startPeriod, thisMonth)

      /*
       * Rent can arrive in instalments, so a month is settled by the total
       * against it rather than by any single payment existing. A month with
       * something but not enough is neither paid nor unpaid — it is part paid,
       * and it still owes the difference.
       */
      const paidByMonth = new Map()
      rentRows.forEach((pay) => {
        if (!pay.period) return
        paidByMonth.set(pay.period, (paidByMonth.get(pay.period) ?? 0) + (Number(pay.amount) || 0))
      })

      const owedByMonth = dueMonths
        .map((month) => ({ month, paid: paidByMonth.get(month) ?? 0 }))
        .filter(({ paid }) => paid < price)
        .map(({ month, paid }) => ({ month, paid, owed: Math.max(price - paid, 0) }))

      const monthsOwed = owedByMonth.map((entry) => entry.month)
      const thisMonthPaid = paidByMonth.get(thisMonth) ?? 0
      const rentStatus =
        price > 0 && thisMonthPaid >= price ? 'paid' : thisMonthPaid > 0 ? 'part' : 'unpaid'

      return {
        ...space,
        scope,
        name: scope === 'apartment' ? `Apartment ${space.number}` : space.name,
        rentStatus,
        price,
        period: thisMonth,
        received: thisMonthPaid,
        shortfall: Math.max(price - thisMonthPaid, 0),
        due: owedByMonth.reduce((sum, entry) => sum + entry.owed, 0),
        monthsOwed,
        owedByMonth,
        dueMonths,
        depositHeld: deposits.reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0),
        occupiedSince: since,
        paymentsForMonth: rentRows.filter((pay) => pay.period === thisMonth),
        earlierPayments: history.filter((pay) => pay.period !== thisMonth),
        history,
        floor: floorById.get(space.floorId),
        occupantName:
          (scope === 'apartment'
            ? currentBookingByApartment.get(key)?.guestName
            : currentBookingByRoom.get(key)?.guestName) ?? '',
      }
    }

    const occupiedRoomsWithRent = [
      ...rooms.filter((room) => room.status === 'occupied').map((r) => describeRent(r, 'room')),
      ...apartments
        .filter((unit) => unit.status === 'occupied')
        .map((a) => describeRent(a, 'apartment')),
    ].sort((a, b) => {
      const byStatus = Number(a.rentStatus === 'paid') - Number(b.rentStatus === 'paid')
      if (byStatus !== 0) return byStatus
      if (a.rentStatus === 'paid') {
        return (
          String(b.paymentsForMonth[0]?.paidOn ?? '').localeCompare(
            String(a.paymentsForMonth[0]?.paidOn ?? ''),
          ) || a.name.localeCompare(b.name)
        )
      }
      return b.monthsOwed.length - a.monthsOwed.length || b.price - a.price
    })

    /** The trail, newest first, with the room or unit it concerns named. */
    const auditWithContext = [...audit].sort((a, b) =>
      String(b.at ?? '').localeCompare(String(a.at ?? '')),
    )

    const openNotices = noticesWithContext.filter((n) => n.isOpen)
    const openReservations = reservationsWithContext.filter((r) => r.isOpen)

    const totals = {
      floors: floors.length,
      apartments: apartments.length,
      apartmentsAvailable: apartments.filter((a) => a.status === 'available').length,
      rooms: rooms.length,
      roomsTaken: rooms.filter((r) => r.status === 'occupied').length,
      roomsFree: rooms.filter((r) => r.status === 'available').length,
      beds: rooms.reduce((s, r) => s + (Number(r.capacity) || 0), 0),
      users: data.users.length,

      // Phase 2
      openNotices: openNotices.length,
      movingOutThisWeek: openNotices.filter(
        (n) => n.daysRemaining !== null && n.daysRemaining >= 0 && n.daysRemaining <= 7,
      ).length,
      overdueMoveOuts: openNotices.filter((n) => n.daysRemaining !== null && n.daysRemaining < 0)
        .length,
      openReservations: openReservations.length,
      arrivingThisWeek: openReservations.filter(
        (r) => r.daysUntilMoveIn !== null && r.daysUntilMoveIn >= 0 && r.daysUntilMoveIn <= 7,
      ).length,
      advanceAgreed: openReservations.reduce((s, r) => s + r.total, 0),
      advanceCollected: openReservations.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
      advanceDue: openReservations.reduce((s, r) => s + r.balance, 0),

      // Rent on the rooms that are taken right now.
      rentRooms: occupiedRoomsWithRent.length,
      rentPaidRooms: occupiedRoomsWithRent.filter((r) => r.rentStatus === 'paid').length,
      rentExpected: occupiedRoomsWithRent.reduce((s, r) => s + r.price, 0),
      rentCollected: occupiedRoomsWithRent.reduce((s, r) => s + r.received, 0),
      rentDue: occupiedRoomsWithRent.reduce((s, r) => s + r.due, 0),
      rentMonthsOwed: occupiedRoomsWithRent.reduce((s, r) => s + r.monthsOwed.length, 0),
      rentUnpaidSpaces: occupiedRoomsWithRent.filter((r) => r.rentStatus !== 'paid').length,
      depositsHeld: occupiedRoomsWithRent.reduce((s, r) => s + r.depositHeld, 0),
    }

    return {
      floorsWithStats,
      roomsByFloor,
      apartmentsByFloor,
      floorById,
      apartmentById,
      roomById,
      floorOf,
      noticesWithContext,
      reservationsWithContext,
      openNoticeByRoom,
      openReservationsByRoom,
      openReservationsByApartment,
      currentBookingByRoom,
      currentBookingByApartment,
      occupiedRoomsWithRent,
      paymentsBySpace,
      paymentsWithContext,
      auditWithContext,
      totals,
    }
  }, [data])

  const value = useMemo(
    () => ({ ...data, ...derived, isLoading, isRefreshing, error, refresh, actions }),
    [data, derived, isLoading, isRefreshing, error, refresh, actions],
  )

  return <DataContext value={value}>{children}</DataContext>
}

export const useData = () => {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used inside <DataProvider>')
  return ctx
}
