import { Button, Card, Chip, toast } from '@heroui/react'
import { useMemo, useState } from 'react'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { DataGrid } from '../components/DataGrid'
import {
  NumberInput,
  SearchInput,
  TextAreaInput,
  TextInput,
} from '../components/Fields'
import { FormModal } from '../components/FormModal'
import { IconLayers, IconPlus } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { RowActions } from '../components/RowActions'
import { CardControls, StatusCard } from '../components/StatusCard'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { useCascade } from '../hooks/useCascade'
import { APARTMENT_STATUS, colorOf, ROOM_STATUS } from '../lib/constants'
import { floorName } from '../lib/format'

const BLANK = { number: 1, label: '', notes: '' }

/** Long floors are trimmed so one busy floor cannot bury the rest. */
const SHOWN = 12

/**
 * One side of a floor's contents — its apartments, or its rooms. The two are
 * separate things that happen to share a floor, so they are listed apart
 * rather than nested one inside the other.
 */
function FloorContents({ title, items, empty, options }) {
  const shown = items.slice(0, SHOWN)
  const hidden = items.length - shown.length

  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
        {title} <span className="tabular-nums">({items.length})</span>
      </p>
      {items.length === 0 ? (
        <p className="text-xs text-muted">{empty}</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {shown.map((item) => (
            <Chip key={item.id} color={colorOf(options, item.status)} size="sm" variant="soft">
              {item.label}
            </Chip>
          ))}
          {hidden > 0 ? (
            <Chip size="sm" variant="tertiary">
              +{hidden} more
            </Chip>
          ) : null}
        </div>
      )}
    </div>
  )
}

export function Floors() {
  const { canEditStructure } = useAuth()
  const { floors, floorsWithStats, apartmentsByFloor, roomsByFloor, actions } = useData()

  const [query, setQuery] = useState('')

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return floorsWithStats.filter(
      (f) =>
        !q ||
        [floorName(f), f.notes, String(f.number)].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        ),
    )
  }, [floorsWithStats, query])

  const openCreate = () => {
    const used = floors.map((f) => f.number)
    setForm({ ...BLANK, number: used.length ? Math.max(...used) + 1 : 1 })
    setErrors({})
    setEditing('new')
  }

  const openEdit = (floor) => {
    setForm({ ...BLANK, ...floor })
    setErrors({})
    setEditing(floor)
  }

  const validate = () => {
    const next = {}
    const currentId = editing === 'new' ? null : editing?.id

    if (!Number.isFinite(form.number)) {
      next.number = 'Enter a floor number.'
    } else if (floors.some((f) => f.number === form.number && f.id !== currentId)) {
      next.number = 'That floor number already exists.'
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const payload = {
        number: form.number,
        label: form.label.trim(),
        notes: form.notes.trim(),
      }
      if (editing === 'new') {
        await actions.floors.create(payload)
        toast.success('Floor added.')
      } else {
        await actions.floors.update(editing.id, payload)
        toast.success('Floor updated.')
      }
      setEditing(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    setIsDeleting(true)
    try {
      await actions.floors.remove(deleting.id)
      toast.success('Floor removed.')
      setDeleting(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const cascade = useCascade('floors', deleting)

  const renderCard = (row) => {
    const pct = row.roomCount > 0 ? Math.round((row.roomsTaken / row.roomCount) * 100) : 0
    return (
      <StatusCard title={row.notes} tone={row.apartmentCount + row.roomCount > 0 ? 'accent' : 'default'}>
        <div className="flex items-start justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--card-line)] bg-surface-secondary text-xs font-semibold tabular-nums">
              {row.number}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">{floorName(row)}</p>
              <p className="truncate text-xs text-muted">
                {row.apartmentCount} unit{row.apartmentCount === 1 ? '' : 's'} · {row.roomCount} rooms
              </p>
            </div>
          </div>
          <CardControls>
            <RowActions
              canEdit={canEditStructure}
              deleteLabel="Delete this floor"
              editLabel="Change this floor"
              isDense
              onDelete={() => setDeleting(row)}
              onEdit={() => openEdit(row)}
            />
          </CardControls>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Rooms taken</span>
            <span className="tabular-nums">
              {row.roomsTaken} of {row.roomCount}
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-[var(--card-line)]">
            <div
              className="h-full rounded-full bg-[var(--tone)] transition-[width] duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="card-divider mt-1 grid gap-4 pt-3 sm:grid-cols-2">
          <FloorContents
            empty="No apartments on this floor yet."
            items={(apartmentsByFloor.get(row.id) ?? []).map((a) => ({
              id: a.id,
              label: `Apartment ${a.number}`,
              status: a.status,
            }))}
            options={APARTMENT_STATUS}
            title="Apartments"
          />
          <FloorContents
            empty="No rooms on this floor yet."
            items={(roomsByFloor.get(row.id) ?? []).map((r) => ({
              id: r.id,
              label: r.name,
              status: r.status,
            }))}
            options={ROOM_STATUS}
            title="Rooms"
          />
        </div>
      </StatusCard>
    )
  }

  return (
    <>
      <PageHeader
        actions={
          canEditStructure ? (
            <Button onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Add a floor
            </Button>
          ) : null
        }
        eyebrow="Your building"
        icon={<IconLayers height={20} width={20} />}
        subtitle="The levels of your building. Each floor has its own apartments and its own rooms."
        title="Floors"
      />

      <Card className="panel-card flex flex-col gap-4 p-4">
        <SearchInput placeholder="Type a floor name or number" value={query} onChange={setQuery} />

        <DataGrid
          columns="xl:grid-cols-2"
          emptyAction={
            floors.length === 0 ? (
              canEditStructure ? (
                <Button size="sm" variant="primary" onPress={openCreate}>
                  Add your first floor
                </Button>
              ) : null
            ) : (
              <Button size="sm" variant="outline" onPress={() => setQuery('')}>
                Clear search
              </Button>
            )
          }
          emptyDescription={
            floors.length === 0
              ? 'Floors are the levels of your building. Add one, then you can put apartments and rooms on it.'
              : 'No floor matches what you typed.'
          }
          emptyIcon={<IconLayers height={22} width={22} />}
          emptyTitle={floors.length === 0 ? 'No floors yet' : 'No floors match'}
          renderCard={renderCard}
          rows={rows}
        />
      </Card>

      <FormModal
        description="Give the floor a number. You can only use each number once."
        icon={<IconLayers height={20} width={20} />}
        isOpen={editing !== null}
        isSubmitting={isSaving}
        submitLabel={editing === 'new' ? 'Add it' : 'Save'}
        title={editing === 'new' ? 'Add a floor' : 'Change this floor'}
        onOpenChange={(open) => !open && setEditing(null)}
        onSubmit={save}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <NumberInput
            description="Use 0 for the ground floor."
            error={errors.number}
            label="Which floor is it?"
            minValue={-5}
            value={form.number}
            onChange={(v) => setForm((f) => ({ ...f, number: v }))}
          />
          <TextInput
            description="You can leave this empty."
            label="Give it a name (if you want)"
            placeholder="Ground floor"
            value={form.label}
            onChange={(v) => setForm((f) => ({ ...f, label: v }))}
          />
          <TextAreaInput
            className="sm:col-span-2"
            label="Anything to remember"
            placeholder="Lobby, store room, anything worth remembering"
            value={form.notes}
            onChange={(v) => setForm((f) => ({ ...f, notes: v }))}
          />
        </div>
      </FormModal>

      <ConfirmDialog
        body={
          cascade ? (
            <>
              <p>
                Deleting{' '}
                <span className="font-medium text-foreground">
                  {deleting ? floorName(deleting) : ''}
                </span>{' '}
                also removes what sits on it.
              </p>
              <p className="mt-2 tabular-nums">
                {cascade.apartments} apartments · {cascade.rooms} rooms ·{' '}
                <span className={cascade.payments > 0 ? 'font-medium text-danger' : ''}>
                  {cascade.payments} recorded payment{cascade.payments === 1 ? '' : 's'}
                </span>
              </p>
            </>
          ) : null
        }
        busyLabel="Deleting…"
        confirmLabel="Yes, delete it"
        isBusy={isDeleting}
        isOpen={deleting !== null}
        title="Delete this floor?"
        onConfirm={confirmDelete}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </>
  )
}
