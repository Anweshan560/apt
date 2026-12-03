import { Button, Card, ProgressCircle, Skeleton } from '@heroui/react'
import { Link, useNavigate } from 'react-router-dom'

import { BackupControls } from '../components/BackupControls'
import { LegacyImport } from '../components/LegacyImport'
import { MonthlyReport } from '../components/MonthlyReport'
import {
  IconApartment,
  IconChevronRight,
  IconDashboard,
  IconLayers,
  IconRoom,
  IconWallet,
} from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { currentPeriod, formatMoney, periodLabel } from '../lib/format'

const DOT_TONES = {
  success: 'bg-success',
  accent: 'bg-accent',
  default: 'bg-border-tertiary',
}

/** One numbered step in the first-run panel. */
function Step({ number, icon, title, detail, done }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-lg text-xs font-semibold tabular-nums ${
          done ? 'bg-success/15 text-success' : 'bg-surface-secondary text-muted'
        }`}
      >
        {done ? '✓' : number}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          {icon}
          {title}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{detail}</p>
      </div>
    </div>
  )
}

/**
 * What Home shows before there is a building to report on.
 *
 * An occupancy ring reading "0%" over "0 of 0 rooms" is not a fact about an
 * empty system, it is a fact about nothing at all — and it makes a working app
 * look broken on first run. This says what to do instead, and marks off each
 * step as it is done so progress is visible while the building is being set up.
 */
function FirstRun({ hasFloors }) {
  const navigate = useNavigate()

  return (
    <Card className="panel-card p-5 sm:p-6">
      <div className="flex flex-col items-start gap-1">
        <span className="grid size-12 place-items-center rounded-2xl border border-border/60 bg-surface-secondary text-muted">
          <IconDashboard height={22} width={22} />
        </span>
        <h2 className="mt-3 text-lg font-semibold">Let us set your building up</h2>
        <p className="max-w-md text-sm leading-relaxed text-muted">
          There is nothing on file yet. Three steps and this page starts reporting on what your
          building is doing.
        </p>
      </div>

      <div className="mt-4 flex flex-col divide-y divide-separator border-y border-separator">
        <Step
          detail="The levels of your building. Everything else sits on one."
          done={hasFloors}
          icon={<IconLayers height={14} width={14} />}
          number={1}
          title="Add your floors"
        />
        <Step
          detail="Rooms are let one at a time; an apartment is let as a whole unit."
          icon={<IconRoom height={14} width={14} />}
          number={2}
          title="Add rooms and apartments"
        />
        <Step
          detail="Book a space for someone, then record the rent they pay each month."
          icon={<IconApartment height={14} width={14} />}
          number={3}
          title="Book them and take rent"
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          onPress={() => navigate(hasFloors ? '/rooms' : '/floors')}
        >
          {hasFloors ? 'Add rooms' : 'Add your first floor'}
        </Button>
        {hasFloors ? (
          <Button size="sm" variant="outline" onPress={() => navigate('/apartments')}>
            Add apartments
          </Button>
        ) : null}
      </div>
    </Card>
  )
}

export function Dashboard() {
  const { user, canManageUsers } = useAuth()
  const { totals, isLoading } = useData()

  const free = totals.roomsFree
  const occupancyPct =
    totals.rooms > 0 ? Math.round((totals.roomsTaken / totals.rooms) * 100) : 0

  // Nothing to let means nothing to report on — see `FirstRun`.
  const isEmpty = totals.rooms === 0 && totals.apartments === 0

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-36 rounded-3xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    )
  }

  return (
    <>
      <PageHeader
        actions={
          canManageUsers ? (
            <>
              <BackupControls />
            </>
          ) : null
        }
        eyebrow="Overview"
        icon={<IconDashboard height={20} width={20} />}
        subtitle={
          isEmpty
            ? `Welcome, ${user?.name?.split(' ')[0]}. There is nothing on file yet.`
            : `Welcome back, ${user?.name?.split(' ')[0]}. Here is how your building looks today.`
        }
        title="Home"
      />

      {isEmpty ? (
        <>
          <FirstRun hasFloors={totals.floors > 0} />
          <LegacyImport />
        </>
      ) : (
        <>
          {/* The one number worth opening the app for. */}
          <div className="hero-card rounded-3xl">
            <div className="flex flex-col gap-5 p-4 sm:flex-row sm:items-center sm:gap-8 sm:p-5">
              <div className="flex items-center gap-4 sm:gap-5">
                <ProgressCircle
                  aria-label="How many rooms are taken"
                  className="shrink-0"
                  size="lg"
                  value={occupancyPct}
                >
                  <ProgressCircle.Track>
                    <ProgressCircle.TrackCircle />
                    <ProgressCircle.FillCircle />
                  </ProgressCircle.Track>
                </ProgressCircle>

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Rooms taken
                  </p>
                  <p className="mt-1 text-3xl font-semibold leading-none tabular-nums sm:text-4xl">
                    {occupancyPct}
                    <span className="text-xl text-muted">%</span>
                  </p>
                  <p className="mt-1.5 text-sm text-muted">
                    {totals.roomsTaken} of {totals.rooms} rooms are taken
                  </p>
                </div>
              </div>

              <div className="grid flex-1 grid-cols-3 gap-3">
                {[
                  ['Free rooms', free, 'success'],
                  ['All rooms', totals.rooms, 'accent'],
                  ['Apartments', totals.apartments, 'default'],
                ].map(([label, value, tone]) => (
                  <div
                    key={label}
                    className="min-w-0 rounded-xl border border-border/60 bg-surface/70 p-2.5 sm:p-3"
                  >
                    <p className="truncate text-[11px] text-muted sm:text-xs">{label}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-lg font-semibold tabular-nums sm:text-xl">
                      <span className={`size-1.5 shrink-0 rounded-full ${DOT_TONES[tone]}`} />
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <LegacyImport />

          {/*
            Arrears are correct but passive — nothing brought them to your attention
            when a new month started. This is the nudge: it appears only while
            something is actually owed, and links straight to the chase list.
          */}
          {totals.rentUnpaidSpaces > 0 ? (
            <Link
              className="tone-card tone-danger tone-card--action flex items-center gap-3 rounded-xl py-3.5 pl-[1.125rem] pr-3.5"
              to="/payments"
            >
              <span className="tone-tile grid size-10 shrink-0 place-items-center rounded-lg">
                <IconWallet height={18} width={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {totals.rentUnpaidSpaces} space{totals.rentUnpaidSpaces === 1 ? '' : 's'} owe rent for{' '}
                  {periodLabel(currentPeriod())}
                </p>
                <p className="truncate text-xs text-muted">
                  {formatMoney(totals.rentDue)} outstanding across {totals.rentMonthsOwed} month
                  {totals.rentMonthsOwed === 1 ? '' : 's'}
                </p>
              </div>
              <IconChevronRight className="shrink-0 text-muted" height={16} width={16} />
            </Link>
          ) : null}

          <MonthlyReport />
        </>
      )}
    </>
  )
}
