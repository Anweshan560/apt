import { Card, Chip } from '@heroui/react'
import { useMemo, useState } from 'react'

import { SearchInput, SelectField } from '../components/Fields'
import { FilterBar } from '../components/FilterBar'
import { IconHistory } from '../components/Icons'
import { EmptyNotice } from '../components/EmptyNotice'
import { PageHeader } from '../components/PageHeader'
import { useData } from '../context/DataContext'
import { labelOf, ROLES } from '../lib/constants'

/**
 * What each kind of entry looks like. Anything that destroys something reads
 * red; money reads green; the rest is quiet.
 */
const KINDS = {
  'payment.record': { label: 'Payment recorded', color: 'success' },
  'payment.remove': { label: 'Payment removed', color: 'danger' },
  'room.create': { label: 'Room added', color: 'accent' },
  'room.update': { label: 'Room changed', color: 'default' },
  'room.status': { label: 'Room status', color: 'warning' },
  'room.remove': { label: 'Room deleted', color: 'danger' },
  'apartment.create': { label: 'Apartment added', color: 'accent' },
  'apartment.update': { label: 'Apartment changed', color: 'default' },
  'apartment.status': { label: 'Apartment status', color: 'warning' },
  'apartment.remove': { label: 'Apartment deleted', color: 'danger' },
  'floor.remove': { label: 'Floor deleted', color: 'danger' },
  'data.reset': { label: 'Data reset', color: 'danger' },
  'data.restore': { label: 'Backup restored', color: 'warning' },
}

const kindOf = (action) => KINDS[action] ?? { label: action, color: 'default' }

/** "2 minutes ago", "yesterday" — how long ago an entry was written. */
const timeAgo = (iso) => {
  const at = new Date(iso)
  if (Number.isNaN(at.valueOf())) return '—'
  const seconds = Math.round((Date.now() - at.getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  return at.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function Activity() {
  const { auditWithContext } = useData()
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return auditWithContext.filter((entry) => {
      const matchesQuery =
        !q ||
        [entry.summary, entry.userName, kindOf(entry.action).label].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        )
      const matchesKind =
        kind === 'all' ||
        (kind === 'destructive'
          ? kindOf(entry.action).color === 'danger'
          : entry.action.startsWith(kind))
      return matchesQuery && matchesKind
    })
  }, [auditWithContext, query, kind])

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        icon={<IconHistory height={20} width={20} />}
        subtitle="Who changed what, and when. Written as things happen — the newest 500 are kept."
        title="Activity"
      />

      <Card className="panel-card flex flex-col gap-4 p-4">
        <FilterBar
          activeCount={kind === 'all' ? 0 : 1}
          columns="sm:grid-cols-2"
          search={
            <SearchInput
              className="sm:max-w-none"
              placeholder="Search what happened, or who did it"
              value={query}
              onChange={setQuery}
            />
          }
        >
          <SelectField
            ariaLabel="Show one kind of change only"
            options={[
              { id: 'all', label: 'Everything' },
              { id: 'destructive', label: 'Deletions and resets', color: 'danger' },
              { id: 'payment', label: 'Payments', color: 'success' },
              { id: 'room', label: 'Rooms', color: 'accent' },
              { id: 'apartment', label: 'Apartments', color: 'accent' },
              { id: 'data', label: 'Backups and resets', color: 'warning' },
            ]}
            value={kind}
            onChange={setKind}
          />
        </FilterBar>

        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Chip size="sm" variant="tertiary">
            {rows.length} entr{rows.length === 1 ? 'y' : 'ies'}
          </Chip>
        </div>

        {rows.length === 0 ? (
          <EmptyNotice
            description="Every change anyone makes from now on is listed here, with who made it."
            icon={<IconHistory height={22} width={22} />}
            title="Nothing recorded yet"
          />
        ) : (
          <div className="flex flex-col divide-y divide-separator">
            {rows.map((entry) => {
              const kindInfo = kindOf(entry.action)
              return (
                <div key={entry.id} className="flex items-start gap-3 py-2.5">
                  <Chip
                    className="mt-0.5 shrink-0"
                    color={kindInfo.color}
                    size="sm"
                    variant="soft"
                  >
                    {kindInfo.label}
                  </Chip>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{entry.summary}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {entry.userName}
                      {entry.userRole ? ` · ${labelOf(ROLES, entry.userRole)}` : ''} ·{' '}
                      {timeAgo(entry.at)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </>
  )
}
