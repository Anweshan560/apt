import { Button, Card, Chip, Tabs, toast } from '@heroui/react'
import { useMemo, useState } from 'react'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { DataGrid } from '../components/DataGrid'
import { DateInput, MoneyInput, SearchInput, SelectField, TextInput } from '../components/Fields'
import { EmptyNotice } from '../components/EmptyNotice'
import { FilterBar } from '../components/FilterBar'
import { FormModal } from '../components/FormModal'
import { IconDownload, IconUser, IconWallet } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { StatCard } from '../components/StatCard'
import { CardControls, StatusCard } from '../components/StatusCard'
import { StatusChip } from '../components/StatusChip'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { labelOf, PAYMENT_KINDS, RENT_PERIODS, RENT_STATUS, ROOM_TYPES } from '../lib/constants'
import {
  currentPeriod,
  daysBack,
  floorName,
  formatDate,
  formatMoney,
  periodLabel,
  periodsBetween,
  startOfThisMonth,
  toDateInput,
} from '../lib/format'

/** How the chip names the window it is summing. */
const PERIOD_PHRASES = {
  today: 'today',
  '7d': 'in the last 7 days',
  '30d': 'in the last 30 days',
  month: 'this month',
  custom: 'in this range',
}

/**
 * The `YYYY-MM-DD` window a period covers, as `[from, to]`. Either end may be
 * empty, which means "no bound on that side" — so a custom range with only a
 * start still works.
 */
const rangeOf = (period, from, to) => {
  const today = toDateInput()
  switch (period) {
    case 'today':
      return [today, today]
    case '7d':
      return [daysBack(6), today]
    case '30d':
      return [daysBack(29), today]
    case 'month':
      return [startOfThisMonth(), today]
    case 'custom':
      return [from, to]
    default:
      return ['', '']
  }
}

const inRange = (day, start, end) => Boolean(day) && !(start && day < start) && !(end && day > end)

/*
 * How many columns the filter row needs, by how many controls are actually in
 * it. The count moves — the status dropdown is only on the spaces tab, and a
 * custom range adds two date boxes — so a fixed three columns left either a
 * hole on the right or a ragged second line. Written out rather than
 * interpolated because Tailwind only sees class names that appear in full.
 */
const FILTER_COLUMNS = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-5',
}

/** One line of the ledger: what was paid, when, and by whom. */
function PaymentRow({ payment, isPast, onRemove }) {
  const isDeposit = payment.kind === 'deposit'
  return (
    <div className="flex items-center gap-2 py-1">
      <span
        className={`size-1.5 shrink-0 rounded-full ${
          isDeposit ? 'bg-accent' : isPast ? 'bg-border-tertiary' : 'bg-success'
        }`}
      />
      {/* A floor under the amount, so the notes beside them all start level. */}
      <span className="min-w-16 shrink-0 text-xs font-medium tabular-nums">
        {formatMoney(payment.amount)}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted">
        {isDeposit ? 'Deposit · ' : ''}
        {formatDate(payment.paidOn)}
        {payment.occupantName ? ` · ${payment.occupantName}` : ''}
      </span>
      {onRemove ? (
        <button
          className="row-action shrink-0 rounded-md px-1.5 py-0.5 text-[10px] text-muted"
          type="button"
          onClick={onRemove}
        >
          Void
        </button>
      ) : null}
    </div>
  )
}

export function Payments() {
  const { canUpdateRoomStatus } = useAuth()
  const { occupiedRoomsWithRent, paymentsWithContext, totals, actions } = useData()
  const [view, setView] = useState('rooms')

  const [query, setQuery] = useState('')
  const [stateFilter, setStateFilter] = useState('all')
  const [period, setPeriod] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [recording, setRecording] = useState(null)
  const [form, setForm] = useState({ amount: 0, paidOn: '', occupantName: '' })
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)
  const [undoing, setUndoing] = useState(null)
  const [isUndoing, setIsUndoing] = useState(false)
  const [voidReason, setVoidReason] = useState('')

  /** Opens the void dialog with a fresh reason box. */
  const askToVoid = (target) => {
    setVoidReason('')
    setUndoing(target)
  }

  const [start, end] = rangeOf(period, from, to)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()

    return occupiedRoomsWithRent.filter((row) => {
      const matchesQuery =
        !q ||
        [row.name, floorName(row.floor), row.occupantName].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        )
      const matchesState = stateFilter === 'all' || row.rentStatus === stateFilter
      if (!matchesQuery || !matchesState) return false
      if (period === 'all') return true

      /*
       * A window is a question about the ledger, so it is asked of every
       * payment the room has ever taken — including ones from a tenant who has
       * since left. That is what makes "who paid me on Monday" answerable after
       * the room has been let to somebody else.
       */
      return row.history.some((pay) => inRange(pay.paidOn, start, end))
    })
  }, [occupiedRoomsWithRent, query, stateFilter, period, start, end])

  /*
   * The ledger view. It answers the question the room cards cannot: what came
   * in, when, and from whom — including for rooms that have since been freed
   * or deleted.
   */
  const ledger = useMemo(() => {
    const q = query.trim().toLowerCase()
    return paymentsWithContext.filter((pay) => {
      const matchesQuery =
        !q ||
        [pay.spaceName, pay.occupantName].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        )
      if (!matchesQuery) return false
      return period === 'all' || inRange(pay.paidOn, start, end)
    })
  }, [paymentsWithContext, query, period, start, end])

  const ledgerTotal = ledger.reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0)

  const openRecord = (row) => {
    // Default to the oldest month still owed, and to exactly what that month is
    // short — the common case is somebody clearing the arrears they are chased for.
    const oldest = row.owedByMonth[0]
    setForm({
      kind: 'rent',
      amount: oldest ? oldest.owed : row.price,
      paidOn: toDateInput(),
      period: oldest?.month ?? row.period,
      occupantName: row.occupantName,
      note: '',
    })
    setErrors({})
    setRecording(row)
  }

  /*
   * Which months a payment may be filed against: everything from the start of
   * this occupancy up to now, plus next month for rent paid in advance.
   */
  const monthOptions = (row) => {
    if (!row) return []
    const months = periodsBetween(row.dueMonths[0] ?? row.period, row.period)
    return months.reverse().map((month) => ({
      id: month,
      label: periodLabel(month),
      hint: (() => {
        const owed = row.owedByMonth.find((entry) => entry.month === month)
        if (!owed) return 'Settled'
        return owed.paid > 0 ? `${formatMoney(owed.owed)} short` : 'Nothing paid'
      })(),
      color: row.monthsOwed.includes(month) ? 'danger' : 'success',
    }))
  }

  const save = async () => {
    const next = {}
    if (!(Number(form.amount) > 0)) next.amount = 'Enter an amount greater than zero.'
    if (!form.paidOn) next.paidOn = 'Pick the day it was paid.'
    else if (form.paidOn > toDateInput()) next.paidOn = 'That day has not happened yet.'
    if (form.kind !== 'deposit' && !form.period) next.period = 'Say which month this settles.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSaving(true)
    try {
      await actions.payments.record({
        scope: recording.scope,
        kind: form.kind,
        note: form.note,
        roomId: recording.scope === 'room' ? recording.id : undefined,
        apartmentId: recording.scope === 'apartment' ? recording.id : undefined,
        amount: Number(form.amount),
        paidOn: form.paidOn,
        period: form.kind === 'deposit' ? null : form.period,
        occupantName: form.occupantName,
      })
      toast.success(`${formatMoney(form.amount)} recorded for ${recording.name}.`)
      setRecording(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setSaving(false)
    }
  }

  const confirmUndo = async () => {
    setIsUndoing(true)
    try {
      await actions.payments.void(undoing.payment.id, voidReason)
      toast.success('That payment was voided. It stays on the record.')
      setUndoing(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsUndoing(false)
    }
  }

  const renderCard = (row) => {
    const isPaid = row.rentStatus === 'paid'
    // While a window is on, show which of this room's payments actually matched.
    const matching = period === 'all' ? [] : row.history.filter((p) => inRange(p.paidOn, start, end))

    return (
      <StatusCard title={row.notes} tone={isPaid ? 'success' : 'danger'}>
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{row.name}</p>
            <p className="truncate text-xs text-muted">
              {row.scope === 'apartment'
                ? 'Whole apartment'
                : labelOf(ROOM_TYPES, row.type)}{' '}
              · {floorName(row.floor)}
            </p>
          </div>
          <StatusChip options={RENT_STATUS} value={row.rentStatus} variant="primary" />
        </div>

        {row.occupantName ? (
          <div className="flex items-center gap-1.5 rounded-lg border border-border/50 bg-surface/60 px-2 py-1">
            <IconUser className="shrink-0 text-muted" height={13} width={13} />
            <span className="min-w-0 flex-1 truncate text-xs font-medium">{row.occupantName}</span>
          </div>
        ) : null}

        {/* Which occupancy this is — the other half of "when was it paid". */}
        <p className="text-xs text-muted">
          {row.occupiedSince
            ? `Taken since ${formatDate(row.occupiedSince)}`
            : 'Taken — no start date recorded'}
        </p>

        <div className="mt-auto flex flex-col gap-2">
          <div className="card-divider flex flex-col gap-1.5 pt-2.5">
            {/*
              The headline is always money *in*, against what is due beside it.
              It used to show the price instead whenever nothing had been paid,
              so the same slot meant two different things depending on the row
              and two cards side by side could not be read off against
              each other.
            */}
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {periodLabel(row.period)}
              </span>
              {row.price > 0 ? (
                <span className="shrink-0 text-[11px] tabular-nums text-muted">
                  of {formatMoney(row.price)}
                </span>
              ) : null}
            </div>

            {row.price === 0 ? (
              <p className="text-xs text-muted">No price set on this space</p>
            ) : (
              <>
                <p className="text-xl font-semibold leading-none tabular-nums">
                  {formatMoney(row.received)}
                </p>
                <div className="h-1 overflow-hidden rounded-full bg-[var(--card-line)]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ${
                      isPaid ? 'bg-success' : 'bg-warning'
                    }`}
                    style={{ width: `${Math.min((row.received / row.price) * 100, 100)}%` }}
                  />
                </div>
              </>
            )}

            {/* One rhythm for every qualifier, rather than a stack of margins. */}
            {row.rentStatus === 'part' || row.monthsOwed.length > 1 || row.depositHeld > 0 ? (
              <div className="flex flex-col gap-0.5">
                {row.rentStatus === 'part' ? (
                  <p className="text-xs font-medium text-warning-soft-foreground">
                    {formatMoney(row.shortfall)} still short this month
                  </p>
                ) : null}
                {row.monthsOwed.length > 1 ? (
                  <p className="text-xs font-medium text-danger">
                    {row.monthsOwed.length} months owed · {formatMoney(row.due)} in arrears
                  </p>
                ) : null}
                {row.depositHeld > 0 ? (
                  <p className="text-xs text-muted">{formatMoney(row.depositHeld)} deposit held</p>
                ) : null}
              </div>
            ) : null}
          </div>

          {row.paymentsForMonth.length > 0 ? (
            <div className="card-divider flex flex-col pt-1.5">
              {row.paymentsForMonth.map((payment) => (
                <PaymentRow
                  key={payment.id}
                  payment={payment}
                  onRemove={canUpdateRoomStatus ? () => askToVoid({ ...row, payment }) : undefined}
                />
              ))}
            </div>
          ) : null}

          {/*
            Money from whoever had this room before. It is deliberately still
            here: the room being re-let does not un-pay an earlier tenant.
          */}
          {row.earlierPayments.length > 0 ? (
            <details className="card-divider pt-1.5">
              <summary className="cursor-pointer text-[11px] text-muted">
                {row.earlierPayments.length} earlier payment
                {row.earlierPayments.length === 1 ? '' : 's'} — other months
              </summary>
              <div className="mt-1 flex flex-col">
                {row.earlierPayments.map((payment) => (
                  <PaymentRow key={payment.id} isPast payment={payment} />
                ))}
              </div>
            </details>
          ) : null}

          {matching.length > 0 ? (
            <p className="text-[11px] text-success-soft-foreground">
              {matching.length} payment{matching.length === 1 ? '' : 's'} in this window
            </p>
          ) : null}
        </div>

        {canUpdateRoomStatus ? (
          <CardControls>
            <Button className="w-full" size="sm" variant="outline" onPress={() => openRecord(row)}>
              Record a payment
            </Button>
          </CardControls>
        ) : null}
      </StatusCard>
    )
  }

  const stillOwing = rows.filter((row) => row.rentStatus !== 'paid').length
  const collectedInView =
    period === 'all'
      ? rows.reduce((sum, row) => sum + row.received, 0)
      : rows.reduce(
          (sum, row) =>
            sum +
            row.history
              .filter((pay) => inRange(pay.paidOn, start, end))
              .reduce((inner, pay) => inner + (Number(pay.amount) || 0), 0),
          0,
        )
  const activeFilters = (stateFilter === 'all' ? 0 : 1) + (period === 'all' ? 0 : 1)

  // Search + period, plus the status dropdown and the custom range when shown.
  const filterCount = 2 + (view === 'rooms' ? 1 : 0) + (period === 'custom' ? 2 : 0)

  const clearFilters = () => {
    setQuery('')
    setStateFilter('all')
    setPeriod('all')
  }

  /*
   * The ledger as a spreadsheet. A rent tracker that cannot hand its figures to
   * an accountant is only half a tool, and this exports exactly what is on
   * screen — the same filters, so what you see is what you get.
   */
  const downloadCsv = () => {
    const cell = (value) => {
      const text = String(value ?? '')
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
    }
    const header = ['Paid on', 'For month', 'Kind', 'Space', 'Floor', 'Who paid', 'Amount', 'Note']
    const lines = [
      header.join(','),
      ...ledger.map((pay) =>
        [
          pay.paidOn,
          pay.period ?? '',
          pay.kind ?? 'rent',
          pay.spaceName,
          pay.floor ? floorName(pay.floor) : '',
          pay.occupantName,
          pay.amount,
          pay.note ?? '',
        ]
          .map(cell)
          .join(','),
      ),
    ]

    const url = URL.createObjectURL(
      // The BOM is what makes Excel read it as UTF-8 rather than mangling names.
      new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `estate-payments-${toDateInput()}.csv`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    toast.success(`${ledger.length} payment${ledger.length === 1 ? '' : 's'} exported.`)
  }

  return (
    <>
      <PageHeader
        eyebrow="Money"
        icon={<IconWallet height={20} width={20} />}
        subtitle={`Rent on every room and apartment that is taken — ${periodLabel(currentPeriod())} and what came before.`}
        title="Payments"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Spaces taken" tone="accent" value={totals.rentRooms} />
        <StatCard
          hint={`of ${totals.rentRooms} taken, for ${periodLabel(currentPeriod())}`}
          label="Paid up"
          tone={totals.rentPaidRooms === totals.rentRooms ? 'success' : 'warning'}
          value={totals.rentPaidRooms}
        />
        <StatCard
          hint={`out of ${formatMoney(totals.rentExpected)} due`}
          label="Rent in"
          progress={totals.rentExpected > 0 ? (totals.rentCollected / totals.rentExpected) * 100 : 0}
          tone="success"
          value={formatMoney(totals.rentCollected)}
        />
        <StatCard
          hint={
            totals.rentMonthsOwed > 0
              ? `${totals.rentMonthsOwed} month${totals.rentMonthsOwed === 1 ? '' : 's'} outstanding`
              : 'Nothing outstanding'
          }
          label="Rent owed"
          tone={totals.rentDue > 0 ? 'danger' : 'default'}
          value={formatMoney(totals.rentDue)}
        />
      </div>

      <Card className="panel-card flex flex-col gap-4 p-4">
        <FilterBar
          activeCount={activeFilters}
          columns={FILTER_COLUMNS[filterCount] ?? 'sm:grid-cols-3'}
          search={
            <SearchInput
              className="sm:max-w-none"
              placeholder="Search a room or a person"
              value={query}
              onChange={setQuery}
            />
          }
        >
          <SelectField
            ariaLabel="Show rent paid in a period"
            options={RENT_PERIODS}
            value={period}
            onChange={setPeriod}
          />
          {view === 'rooms' ? (
            <SelectField
              ariaLabel="Show paid or unpaid only"
              options={[{ id: 'all', label: 'Paid or not — show all' }, ...RENT_STATUS]}
              value={stateFilter}
              onChange={setStateFilter}
            />
          ) : null}

          {period === 'custom' ? (
            <>
              <DateInput label="Paid from" value={from} onChange={setFrom} />
              <DateInput label="Paid up to" value={to} onChange={setTo} />
            </>
          ) : null}
        </FilterBar>

        {/*
          One line: the view switch, then what that view adds up to, then the
          action belonging to it. `min-w-0` on the middle group is what lets it
          give way first — without it a long chip would push the switch onto a
          line of its own, which is exactly what the segmented styling and the
          nowrap below are there to prevent.
        */}
        <div className="card-divider flex items-center gap-3 pt-4">
          <Tabs
            aria-label="What to show"
            className="segmented shrink-0"
            selectedKey={view}
            size="sm"
            onSelectionChange={(key) => setView(String(key))}
          >
            <Tabs.List>
              <Tabs.Tab id="rooms">Spaces taken</Tabs.Tab>
              <Tabs.Tab id="ledger">All payments</Tabs.Tab>
            </Tabs.List>
          </Tabs>

          <div className="scroll-pane flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            {view === 'rooms' ? (
              <>
                <Chip size="sm" variant="tertiary">
                  {rows.length} shown
                </Chip>
                <Chip color={stillOwing > 0 ? 'danger' : 'success'} size="sm" variant="soft">
                  {stillOwing} still owing
                </Chip>
                {period !== 'all' ? (
                  <Chip color="success" size="sm" variant="soft">
                    {formatMoney(collectedInView)} collected {PERIOD_PHRASES[period] ?? ''}
                  </Chip>
                ) : null}
              </>
            ) : (
              <>
                <Chip size="sm" variant="tertiary">
                  {ledger.length} payment{ledger.length === 1 ? '' : 's'}
                </Chip>
                <Chip color="success" size="sm" variant="soft">
                  {formatMoney(ledgerTotal)} in total
                </Chip>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeFilters > 0 || query.trim() ? (
              <Button size="sm" variant="ghost" onPress={clearFilters}>
                Clear filters
              </Button>
            ) : null}
            {view === 'ledger' ? (
              <Button
                isDisabled={ledger.length === 0}
                size="sm"
                variant="outline"
                onPress={downloadCsv}
              >
                <IconDownload height={15} width={15} />
                Export CSV
              </Button>
            ) : null}
          </div>
        </div>

        {view === 'rooms' ? (
          <DataGrid
            emptyAction={
              occupiedRoomsWithRent.length === 0 ? null : (
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    setQuery('')
                    setStateFilter('all')
                    setPeriod('all')
                  }}
                >
                  Clear filters
                </Button>
              )
            }
            emptyDescription={
              occupiedRoomsWithRent.length === 0
                ? 'Rent is owed by whoever is in a space, so a room or apartment appears here once it is taken.'
                : 'Nothing here fits the search and filters you have set.'
            }
            emptyIcon={<IconWallet height={22} width={22} />}
            emptyTitle={
              occupiedRoomsWithRent.length === 0
                ? 'Nothing is taken right now'
                : 'No spaces match'
            }
            renderCard={renderCard}
            rows={rows}
          />
        ) : ledger.length === 0 ? (
          <EmptyNotice
            description="No rent has been recorded in the window you are looking at."
            icon={<IconWallet height={22} width={22} />}
            title="No payments here"
          />
        ) : (
          <div className="flex flex-col divide-y divide-separator">
            {ledger.map((pay) => (
              <div key={pay.id} className="flex items-center gap-3 py-2.5">
                <span
                  className={`size-2 shrink-0 rounded-full ${
                    pay.isCurrentStay ? 'bg-success' : 'bg-border-tertiary'
                  }`}
                  title={pay.isCurrentStay ? 'This stay' : 'An earlier stay'}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {pay.spaceName}
                    {pay.floor ? (
                      <span className="font-normal text-muted"> · {floorName(pay.floor)}</span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {formatDate(pay.paidOn)}
                    {pay.period ? ` · for ${periodLabel(pay.period)}` : ''}
                    {pay.occupantName ? ` · ${pay.occupantName}` : ''}
                  </p>
                </div>
                {/*
                  A fixed, right-aligned column so the amounts read down the
                  page as a column of figures rather than sitting wherever the
                  text beside them happens to end.
                */}
                <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums">
                  {formatMoney(pay.amount)}
                </span>
                {canUpdateRoomStatus ? (
                  <button
                    className="row-action w-12 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] text-muted"
                    type="button"
                    onClick={() => askToVoid({ name: pay.spaceName, payment: pay })}
                  >
                    Undo
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      <FormModal
        description={recording ? `${recording.name} · ${floorName(recording.floor)}` : undefined}
        icon={<IconWallet height={20} width={20} />}
        isOpen={recording !== null}
        isSubmitting={isSaving}
        submitLabel="Record it"
        title="Record a rent payment"
        onOpenChange={(open) => !open && setRecording(null)}
        onSubmit={save}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            className="sm:col-span-2"
            description="A deposit is money you hold and give back. It settles no month."
            label="What is this payment for?"
            options={PAYMENT_KINDS}
            value={form.kind}
            onChange={(v) => setForm((f) => ({ ...f, kind: v }))}
          />
          <MoneyInput
            description="Defaults to what is still short for that month."
            error={errors.amount}
            isRequired
            label="How much came in"
            value={Number(form.amount) || 0}
            onChange={(v) => setForm((f) => ({ ...f, amount: v }))}
          />
          <DateInput
            description="Back-date it if the money came in earlier."
            error={errors.paidOn}
            isRequired
            label="Day it was paid"
            value={form.paidOn}
            onChange={(v) => setForm((f) => ({ ...f, paidOn: v }))}
          />
          {form.kind !== 'deposit' ? (
            <SelectField
              className="sm:col-span-2"
              description="Rent is owed by the month. This is the month the money settles, which need not be the month it arrived."
              error={errors.period}
              isRequired
              label="Which month it settles"
              options={monthOptions(recording)}
              value={form.period}
              onChange={(v) => setForm((f) => ({ ...f, period: v }))}
            />
          ) : null}
          <TextInput
            className="sm:col-span-2"
            label="Anything to note"
            placeholder="Paid in cash, part payment, …"
            value={form.note}
            onChange={(v) => setForm((f) => ({ ...f, note: v }))}
          />
          <TextInput
            className="sm:col-span-2"
            description="Kept with the payment, so it stays clear who paid even after they leave."
            label="Who paid"
            placeholder="Their name"
            value={form.occupantName}
            onChange={(v) => setForm((f) => ({ ...f, occupantName: v }))}
          />
        </div>
      </FormModal>

      <ConfirmDialog
        body={
          undoing ? (
            <>
              <p>
                <span className="font-medium text-foreground">
                  {formatMoney(undoing.payment.amount)}
                </span>{' '}
                recorded on {formatDate(undoing.payment.paidOn)} for {undoing.name} will be marked
                void.
              </p>
              <p className="mt-2">
                It stays on the record with your name against it, so a mistake and its correction
                are both visible to whoever reconciles the books later.
              </p>
              <TextInput
                className="mt-3"
                label="Why?"
                placeholder="Recorded twice, wrong room, …"
                value={voidReason}
                onChange={setVoidReason}
              />
            </>
          ) : null
        }
        busyLabel="Voiding…"
        confirmLabel="Yes, void it"
        isBusy={isUndoing}
        isOpen={undoing !== null}
        title="Void this payment?"
        onConfirm={confirmUndo}
        onOpenChange={(open) => !open && setUndoing(null)}
      />
    </>
  )
}
