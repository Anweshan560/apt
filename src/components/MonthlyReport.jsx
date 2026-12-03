import { Button, Card, toast } from '@heroui/react'

import { IconDownload, IconLayers } from './Icons'
import { useData } from '../context/DataContext'
import { currentPeriod, floorName, formatMoney, periodLabel, toMajor } from '../lib/format'

const STATUS_LABEL = { paid: 'Paid', part: 'Part paid', unpaid: 'Unpaid' }

/*
 * A spreadsheet opens a bare comma-separated field as whatever it looks like —
 * a room called "3,1" becomes two columns. Every cell is quoted, and an
 * embedded quote is doubled, which is the whole of the CSV escaping rule.
 */
const csvCell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
const csvRow = (cells) => cells.map(csvCell).join(',')

/** One figure in the summary strip. */
function Figure({ label, value, hint }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-surface/70 p-3">
      <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted">
        {label}
      </p>
      <p className="mt-1.5 break-words text-xl font-semibold leading-none tabular-nums">{value}</p>
      {hint ? <p className="mt-1.5 truncate text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

/**
 * The month's rent and occupancy, in one place.
 *
 * This reports on what the building is actually doing month to month — rooms
 * let and rent banked — rather than on anything in the diary. Every number is
 * read from what the Payments page already works out, so the report and the
 * chase list cannot disagree: there is one definition of "paid" and it lives
 * in `DataContext`.
 */
export function MonthlyReport() {
  const { totals, floorsWithStats, occupiedRoomsWithRent } = useData()

  const period = currentPeriod()
  const collectedPct =
    totals.rentExpected > 0 ? Math.round((totals.rentCollected / totals.rentExpected) * 100) : 0

  /*
   * Rooms and whole apartments are let side by side on a floor, so a floor's
   * lettable spaces are both together. `floorsWithStats` counts rooms alone,
   * which is what the Floors page wants; the occupied side is counted from the
   * rent rows, the one list that already spans both.
   */
  const byFloor = floorsWithStats
    .map((floor) => {
      const spaces = occupiedRoomsWithRent.filter((space) => space.floorId === floor.id)
      const lettable = floor.roomCount + floor.apartmentCount
      return {
        id: floor.id,
        name: floorName(floor),
        lettable,
        taken: spaces.length,
        takenPct: lettable > 0 ? Math.round((spaces.length / lettable) * 100) : 0,
        collected: spaces.reduce((sum, space) => sum + space.received, 0),
        due: spaces.reduce((sum, space) => sum + space.due, 0),
      }
    })
    .filter((floor) => floor.lettable > 0)

  /*
   * The download is the same report a row at a time, so it can be totted up
   * elsewhere or kept as the month's record. Money goes out in major units — a
   * spreadsheet should not have to know the ledger stores minor ones.
   */
  const download = () => {
    try {
      const lines = [
        csvRow([`Rent and occupancy — ${periodLabel(period)}`]),
        '',
        csvRow([
          'Floor',
          'Space',
          'Occupant',
          'Status',
          'Rent due',
          'Received',
          'Outstanding',
          'Months owed',
          'Deposit held',
        ]),
        ...occupiedRoomsWithRent.map((space) =>
          csvRow([
            space.floor ? floorName(space.floor) : '',
            space.name,
            space.occupantName,
            STATUS_LABEL[space.rentStatus] ?? space.rentStatus,
            toMajor(space.price).toFixed(2),
            toMajor(space.received).toFixed(2),
            toMajor(space.due).toFixed(2),
            space.monthsOwed.length,
            toMajor(space.depositHeld).toFixed(2),
          ]),
        ),
        '',
        csvRow([
          'Total',
          `${totals.rentRooms} spaces let`,
          '',
          `${totals.rentPaidRooms} paid`,
          toMajor(totals.rentExpected).toFixed(2),
          toMajor(totals.rentCollected).toFixed(2),
          toMajor(totals.rentDue).toFixed(2),
          totals.rentMonthsOwed,
          toMajor(totals.depositsHeld).toFixed(2),
        ]),
      ]

      const url = URL.createObjectURL(
        // The BOM is what makes Excel read the file as UTF-8 rather than guess.
        new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = `estate-report-${period}.csv`
      document.body.append(link)
      link.click()
      link.remove()
      // Revoking immediately can cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      toast.success('Report downloaded.')
    } catch (error) {
      toast.danger(error.message)
    }
  }

  return (
    <Card className="panel-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium">Report</h2>
          <p className="truncate text-sm text-muted">Rent and occupancy for {periodLabel(period)}</p>
        </div>
        <Button size="sm" variant="outline" onPress={download}>
          <IconDownload height={15} width={15} />
          Download CSV
        </Button>
      </div>

      {totals.rentRooms === 0 ? (
        <p className="py-6 text-sm text-muted">
          Nothing is let yet, so there is no rent to report on this month.
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure
              hint={`of ${formatMoney(totals.rentExpected)} due`}
              label="Rent in"
              value={formatMoney(totals.rentCollected)}
            />
            <Figure
              hint={`${totals.rentPaidRooms} of ${totals.rentRooms} spaces settled`}
              label="Collected"
              value={`${collectedPct}%`}
            />
            <Figure
              hint={
                totals.rentMonthsOwed > 0
                  ? `across ${totals.rentMonthsOwed} month${totals.rentMonthsOwed === 1 ? '' : 's'}`
                  : 'nothing outstanding'
              }
              label="Still owed"
              value={formatMoney(totals.rentDue)}
            />
            <Figure
              hint="held against the rooms"
              label="Deposits"
              value={formatMoney(totals.depositsHeld)}
            />
          </div>

          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--card-line)]">
            <div
              className="h-full rounded-full bg-success transition-[width] duration-500"
              style={{ width: `${Math.min(Math.max(collectedPct, 0), 100)}%` }}
            />
          </div>

          {/* Where the money and the empty rooms actually are. */}
          {byFloor.length > 0 ? (
            <div className="mt-5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                <IconLayers height={13} width={13} />
                By floor
              </p>

              <div className="mt-2 flex flex-col divide-y divide-separator">
                {byFloor.map((floor) => (
                  <div key={floor.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{floor.name}</p>
                      <p className="truncate text-xs text-muted">
                        {floor.taken} of {floor.lettable} let · {floor.takenPct}% full
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-medium tabular-nums">
                        {formatMoney(floor.collected)}
                      </p>
                      <p className="text-xs tabular-nums text-muted">
                        {floor.due > 0 ? `${formatMoney(floor.due)} owed` : 'all in'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </Card>
  )
}
