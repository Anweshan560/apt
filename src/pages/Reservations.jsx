import { Button, Card, Chip, toast } from '@heroui/react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { BookingDialog } from '../components/BookingDialog'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Countdown } from '../components/Countdown'
import { DataGrid } from '../components/DataGrid'
import { MoneyInput, SearchInput, SelectField } from '../components/Fields'
import { FilterBar } from '../components/FilterBar'
import { FormModal, FormSection } from '../components/FormModal'
import { IconBed, IconWallet } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { RowActions } from '../components/RowActions'
import { StatCard } from '../components/StatCard'
import { CardControls, StatusCard } from '../components/StatusCard'
import { StatusChip } from '../components/StatusChip'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { isOpenEnded, PAYMENT_STATE, RESERVATION_STATUS } from '../lib/constants'
import {
  balanceOf,
  floorName,
  formatDate,
  formatMoney,
  occupancyLabel,
  stayLabel,
  urgencyTone,
} from '../lib/format'

/** Paid-versus-total as a bar plus the amounts underneath. */
function PaymentMeter({ booking }) {
  const total = booking.total ?? 0
  const paid = Number(booking.paidAmount) || 0
  const pct = total > 0 ? Math.min(Math.round((paid / total) * 100), 100) : 0

  if (total === 0) return <span className="text-xs text-muted">No money agreed</span>

  return (
    <div className="flex flex-col gap-1">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-secondary">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${
            pct >= 100 ? 'bg-success' : 'bg-warning'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs tabular-nums text-muted">
        <span>{formatMoney(paid)} paid</span>
        <span>of {formatMoney(total)}</span>
      </div>
    </div>
  )
}

export function Reservations() {
  const { canEditStructure } = useAuth()
  const navigate = useNavigate()
  const { reservationsWithContext, floorOf, actions } = useData()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('open')
  const [paymentFilter, setPaymentFilter] = useState('all')

  const [editing, setEditing] = useState(null)

  const [deleting, setDeleting] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const [movingIn, setMovingIn] = useState(null)
  const [isMovingIn, setIsMovingIn] = useState(false)

  const [paying, setPaying] = useState(null)
  const [payAmount, setPayAmount] = useState(0)
  const [payError, setPayError] = useState('')
  const [isPaying, setIsPaying] = useState(false)

  /** What the booking covers, in one line. */
  const placeOf = (booking) => {
    if (booking.scope === 'apartment') {
      return {
        title: `Apartment ${booking.apartment?.number ?? '—'}`,
        subtitle: `The whole apartment · ${floorName(floorOf(booking.apartment))}`,
      }
    }
    return {
      title: booking.room?.name ?? 'Unknown room',
      subtitle: `Room · ${floorName(floorOf(booking.room))}`,
    }
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return reservationsWithContext
      .filter((booking) => {
        const place = placeOf(booking)
        const matchesQuery =
          !q ||
          [booking.guestName, booking.phone, place.title].some((field) =>
            String(field ?? '')
              .toLowerCase()
              .includes(q),
          )
        const matchesStatus =
          statusFilter === 'all' ||
          (statusFilter === 'open' ? booking.isOpen : booking.status === statusFilter)
        const matchesPayment = paymentFilter === 'all' || booking.paymentState === paymentFilter
        return matchesQuery && matchesStatus && matchesPayment
      })
      .sort((a, b) => (a.daysUntilMoveIn ?? 9e9) - (b.daysUntilMoveIn ?? 9e9))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservationsWithContext, query, statusFilter, paymentFilter, floorOf])

  const openEdit = (booking) => {
    const place = placeOf(booking)
    setEditing({
      booking,
      target: {
        scope: booking.scope,
        id: booking.scope === 'apartment' ? booking.apartmentId : booking.roomId,
        title: place.title,
        subtitle: place.subtitle,
      },
    })
  }

  const confirmDelete = async () => {
    setIsDeleting(true)
    try {
      await actions.reservations.remove(deleting.id)
      toast.success('Deleted.')
      setDeleting(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const confirmMoveIn = async () => {
    setIsMovingIn(true)
    try {
      await actions.reservations.completeMoveIn(movingIn.id)
      toast.success(`${movingIn.guestName} has moved in.`)
      setMovingIn(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsMovingIn(false)
    }
  }

  const openPayment = (booking) => {
    setPayAmount(balanceOf(booking))
    setPayError('')
    setPaying(booking)
  }

  const submitPayment = async () => {
    setPayError('')
    setIsPaying(true)
    try {
      await actions.reservations.recordPayment(paying.id, payAmount)
      toast.success(`${formatMoney(payAmount)} added for ${paying.guestName}.`)
      setPaying(null)
    } catch (error) {
      setPayError(error.message)
    } finally {
      setIsPaying(false)
    }
  }

  const renderCard = (row) => {
    const place = placeOf(row)
    return (
      <StatusCard
        openLabel={`Change the booking for ${row.guestName}`}
        title={row.notes}
        tone={row.isOpen ? urgencyTone(row.daysUntilMoveIn) : 'default'}
        onOpen={canEditStructure ? () => openEdit(row) : undefined}
      >
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{row.guestName}</p>
            <p className="truncate text-xs text-muted">
              {place.title} · {place.subtitle}
            </p>
          </div>
          <CardControls>
            <RowActions
              canEdit={canEditStructure}
              deleteLabel="Delete this booking"
              editLabel="Change this booking"
              isDense
              onDelete={() => setDeleting(row)}
              onEdit={() => openEdit(row)}
            />
          </CardControls>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <StatusChip options={RESERVATION_STATUS} value={row.status} variant="primary" />
          {row.scope === 'apartment' ? (
            <Chip size="sm" variant="tertiary">
              Whole apartment
            </Chip>
          ) : null}
          {isOpenEnded(row) ? (
            <Chip color="accent" size="sm" variant="soft">
              Until further notice
            </Chip>
          ) : null}
          {row.isOpen ? <Countdown days={row.daysUntilMoveIn} overdueLabel="late" /> : null}
        </div>

        {/*
          A dated stay reads "92 days · from 30 Aug 2026 until 30 Nov 2026". An
          open one would say "no end date … until further notice" — the same
          fact twice — so it just gives the start and the one phrase.
        */}
        <p className="text-xs text-muted">
          {isOpenEnded(row)
            ? `From ${formatDate(row.expectedMoveIn)} · until further notice`
            : `${occupancyLabel(row)} · from ${formatDate(row.expectedMoveIn)} ${stayLabel(row)}`}
        </p>

        <div className="mt-auto flex flex-col gap-2">
          <PaymentMeter booking={row} />
          <div className="flex items-center justify-between gap-2">
            <StatusChip options={PAYMENT_STATE} value={row.paymentState} />
            {row.balance > 0 ? (
              <span className="text-xs font-medium tabular-nums text-danger">
                {formatMoney(row.balance)} still owed
              </span>
            ) : null}
          </div>
        </div>

        {row.isOpen && canEditStructure ? (
          <CardControls className="flex gap-1.5">
            {row.balance > 0 ? (
              <Button
                className="flex-1"
                size="sm"
                variant="outline"
                onPress={() => openPayment(row)}
              >
                Add money
              </Button>
            ) : null}
            <Button className="flex-1" size="sm" variant="outline" onPress={() => setMovingIn(row)}>
              They moved in
            </Button>
          </CardControls>
        ) : null}
      </StatusCard>
    )
  }

  // Anything moved off its default is worth announcing on the collapsed button.
  const activeFilters =
    (statusFilter === 'open' ? 0 : 1) + (paymentFilter === 'all' ? 0 : 1)

  const open = reservationsWithContext.filter((r) => r.isOpen)
  const arrivingThisWeek = open.filter(
    (r) => r.daysUntilMoveIn !== null && r.daysUntilMoveIn >= 0 && r.daysUntilMoveIn <= 7,
  ).length

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setPaymentFilter('all')
  }

  /*
   * Nothing on file at all, or a filter hiding what is. The status filter
   * starts on "open", so a page whose bookings have all ended is the filtered
   * case and needs a way back to them.
   */
  const hasNoBookings = reservationsWithContext.length === 0
  const empty = hasNoBookings
    ? {
        title: 'Nothing is booked',
        description:
          'Bookings are made against a space. Open Rooms or Apartments and book the one you want.',
        action: (
          <Button size="sm" variant="primary" onPress={() => navigate('/rooms')}>
            Go to rooms
          </Button>
        ),
      }
    : {
        title: 'No bookings match',
        description: 'Nothing here fits the search and filters you have set.',
        action: (
          <Button size="sm" variant="outline" onPress={clearFilters}>
            Clear filters
          </Button>
        ),
      }
  const totalDue = open.reduce((sum, r) => sum + r.balance, 0)
  const collected = open.reduce((sum, r) => sum + (Number(r.paidAmount) || 0), 0)
  const agreed = open.reduce((sum, r) => sum + r.total, 0)

  return (
    <>
      <PageHeader
        eyebrow="People"
        icon={<IconWallet height={20} width={20} />}
        subtitle="Rooms and apartments someone has booked, what they have paid, and what they still owe."
        title="Bookings"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Bookings" tone="accent" value={open.length} />
        <StatCard
          hint="Coming in the next 7 days"
          label="Coming this week"
          tone="warning"
          value={arrivingThisWeek}
        />
        <StatCard
          hint={`out of ${formatMoney(agreed)} agreed`}
          label="Money received"
          progress={agreed > 0 ? (collected / agreed) * 100 : 0}
          tone="success"
          value={formatMoney(collected)}
        />
        <StatCard
          hint="Still to come in"
          label="Money still owed"
          tone={totalDue > 0 ? 'danger' : 'default'}
          value={formatMoney(totalDue)}
        />
      </div>

      <Card className="panel-card flex flex-col gap-4 p-4">
        <FilterBar
          activeCount={activeFilters}
          search={
            <SearchInput
              className="sm:max-w-none"
              placeholder="Type a person's name or a room"
              value={query}
              onChange={setQuery}
            />
          }
        >
          <SelectField
            ariaLabel="Show one kind of booking only"
            options={[
              { id: 'open', label: 'Still going on' },
              { id: 'all', label: 'All bookings' },
              ...RESERVATION_STATUS,
            ]}
            value={statusFilter}
            onChange={setStatusFilter}
          />
          <SelectField
            ariaLabel="Show by what they have paid"
            options={[{ id: 'all', label: 'Paid or not — show all' }, ...PAYMENT_STATE]}
            value={paymentFilter}
            onChange={setPaymentFilter}
          />
        </FilterBar>

        <DataGrid
          emptyAction={empty.action}
          emptyDescription={empty.description}
          emptyIcon={<IconBed height={22} width={22} />}
          emptyTitle={empty.title}
          renderCard={renderCard}
          rows={rows}
        />
      </Card>

      <BookingDialog
        booking={editing?.booking}
        target={editing?.target}
        onOpenChange={(isOpen) => !isOpen && setEditing(null)}
      />

      {/* Record a payment against the outstanding balance. */}
      <FormModal
        description={
          paying
            ? `${paying.guestName} still owes ${formatMoney(balanceOf(paying))}.`
            : undefined
        }
        icon={<IconWallet height={20} width={20} />}
        isOpen={paying !== null}
        isSubmitting={isPaying}
        size="sm"
        submitLabel="Save it"
        title="Money received"
        onOpenChange={(isOpen) => !isOpen && setPaying(null)}
        onSubmit={submitPayment}
      >
        <FormSection columns="grid-cols-1">
          <MoneyInput
            description="This gets added to what they have already paid."
            error={payError}
            label="How much did they pay?"
            maxValue={paying ? balanceOf(paying) : undefined}
            value={Number(payAmount) || 0}
            onChange={setPayAmount}
          />
        </FormSection>
      </FormModal>

      <ConfirmDialog
        body={
          <p>
            This deletes the booking for{' '}
            <span className="font-medium text-foreground">{deleting?.guestName}</span>, and the note
            that they already paid {formatMoney(deleting?.paidAmount ?? 0)}.
          </p>
        }
        busyLabel="Deleting…"
        confirmLabel="Yes, delete it"
        isBusy={isDeleting}
        isOpen={deleting !== null}
        title="Delete this booking?"
        onConfirm={confirmDelete}
        onOpenChange={(isOpen) => !isOpen && setDeleting(null)}
      />

      <ConfirmDialog
        body={
          <>
            <p>
              This says <span className="font-medium text-foreground">{movingIn?.guestName}</span>{' '}
              has arrived
              {movingIn?.scope === 'apartment'
                ? ' and marks the whole apartment as taken.'
                : ' and marks that room as taken.'}
            </p>
            {movingIn?.balance > 0 ? (
              <p className="mt-2 text-danger">
                Careful: they still owe {formatMoney(movingIn.balance)}.
              </p>
            ) : null}
          </>
        }
        busyLabel="Updating…"
        confirmLabel="Yes, they moved in"
        icon={<IconBed height={18} width={18} />}
        isBusy={isMovingIn}
        isOpen={movingIn !== null}
        title="Have they moved in?"
        tone="accent"
        onConfirm={confirmMoveIn}
        onOpenChange={(isOpen) => !isOpen && setMovingIn(null)}
      />
    </>
  )
}
