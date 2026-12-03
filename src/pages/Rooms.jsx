import { Button, Card, Chip, toast } from '@heroui/react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { Countdown } from '../components/Countdown'
import { DataGrid } from '../components/DataGrid'
import {
  MoneyInput,
  NumberInput,
  SearchInput,
  SelectField,
  TextAreaInput,
  TextInput,
} from '../components/Fields'
import { FilterBar } from '../components/FilterBar'
import { FormModal, FormSection } from '../components/FormModal'
import { IconPlus, IconRoom, IconUser } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { RowActions } from '../components/RowActions'
import { BookingDialog } from '../components/BookingDialog'
import { CardControls, StatusCard } from '../components/StatusCard'
import { StatusChip } from '../components/StatusChip'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { useCascade } from '../hooks/useCascade'
import { colorOf, labelOf, ROOM_STATUS, ROOM_TYPES } from '../lib/constants'
import { describeDays, floorName, formatMoney, occupancyLabel } from '../lib/format'

const BLANK = {
  floorId: '',
  name: '',
  type: 'bedroom',
  capacity: 1,
  price: 0,
  status: 'available',
  notes: '',
}

/** Names the customer holding a room, and how long they have it for. */
function OccupantLine({ booking }) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-border/50 bg-surface/60 px-2 py-1">
      <IconUser className="shrink-0 text-muted" height={13} width={13} />
      <span className="min-w-0 flex-1 truncate text-xs font-medium">{booking.guestName}</span>
      <span className="shrink-0 text-[10px] tabular-nums text-muted">
        {booking.status === 'moved_in' && booking.daysUntilFree !== null
          ? `free ${describeDays(booking.daysUntilFree)}`
          : occupancyLabel(booking)}
      </span>
    </div>
  )
}

export function Rooms() {
  const { canEditStructure, canUpdateRoomStatus } = useAuth()
  const navigate = useNavigate()
  const {
    floorsWithStats,
    rooms,
    floorOf,
    actions,
    openNoticeByRoom,
    openReservationsByRoom,
    currentBookingByRoom,
  } = useData()

  const [query, setQuery] = useState('')
  const [floorFilter, setFloorFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [statusBusyId, setStatusBusyId] = useState(null)
  const [booking, setBooking] = useState(null)

  /**
   * Clicking a room card books it. If the room is already held, the same click
   * reopens that booking rather than stacking a second one on top.
   */
  const openBooking = (room) => {
    const existing = (openReservationsByRoom.get(room.id) ?? [])[0]
    setBooking({
      booking: existing,
      target: {
        scope: 'room',
        id: room.id,
        title: room.name,
        subtitle: floorName(floorOf(room)),
        price: Number(room.price) || 0,
      },
    })
  }

  const floorOptions = floorsWithStats.map((f) => ({ id: f.id, label: floorName(f) }))

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rooms.filter((room) => {
      const floor = floorOf(room)
      const matchesQuery =
        !q ||
        [room.name, floorName(floor), labelOf(ROOM_TYPES, room.type)].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        )
      const matchesFloor = floorFilter === 'all' || room.floorId === floorFilter
      const matchesStatus = statusFilter === 'all' || room.status === statusFilter
      const matchesType = typeFilter === 'all' || room.type === typeFilter
      return matchesQuery && matchesFloor && matchesStatus && matchesType
    })
  }, [rooms, floorOf, query, floorFilter, statusFilter, typeFilter])

  const openCreate = () => {
    setForm({ ...BLANK, floorId: floorsWithStats[0]?.id ?? '' })
    setErrors({})
    setEditing('new')
  }

  const openEdit = (room) => {
    setForm({ ...BLANK, ...room })
    setErrors({})
    setEditing(room)
  }

  /** Beds in use are moved by bookings alone, so always read the live count. */
  const bedsInUse = () => {
    if (editing === 'new') return 0
    return Number(rooms.find((r) => r.id === editing.id)?.occupied ?? editing.occupied) || 0
  }

  const validate = () => {
    const next = {}
    const currentId = editing === 'new' ? null : editing?.id

    if (!form.floorId) next.floorId = 'Pick the floor this room is on.'
    if (!form.name.trim()) {
      next.name = 'A room name is required.'
    } else if (
      rooms.some(
        (r) =>
          r.floorId === form.floorId &&
          r.name.trim().toLowerCase() === form.name.trim().toLowerCase() &&
          r.id !== currentId,
      )
    ) {
      next.name = 'That room name is already used on this floor.'
    }
    // Every room is let for money, so it cannot be saved without a price.
    if (!(Number(form.price) > 0)) next.price = 'Set what this room costs.'

    const inUse = bedsInUse()
    if (form.capacity < inUse) {
      next.capacity = `${inUse} of these beds ${inUse === 1 ? 'is' : 'are'} in use — move them out first.`
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const payload = {
        floorId: form.floorId,
        name: form.name.trim(),
        type: form.type,
        capacity: Number(form.capacity) || 0,
        price: Number(form.price) || 0,
        status: form.status,
        notes: form.notes.trim(),
      }
      if (editing === 'new') {
        await actions.rooms.create(payload)
        toast.success(`${payload.name} added.`)
      } else {
        await actions.rooms.update(editing.id, payload)
        toast.success(`${payload.name} updated.`)
      }
      setEditing(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async (room, status) => {
    setStatusBusyId(room.id)
    try {
      await actions.rooms.update(room.id, { status })
      toast.success(`${room.name} is now ${labelOf(ROOM_STATUS, status).toLowerCase()}.`)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setStatusBusyId(null)
    }
  }

  const cascade = useCascade('rooms', deleting)

  const confirmDelete = async () => {
    setIsDeleting(true)
    try {
      await actions.rooms.remove(deleting.id)
      toast.success('Room removed.')
      setDeleting(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const renderCard = (row) => {
    const floor = floorOf(row)
    return (
      <StatusCard
        openLabel={`Book ${row.name}`}
        title={row.notes}
        tone={colorOf(ROOM_STATUS, row.status)}
        onOpen={canEditStructure ? () => openBooking(row) : undefined}
      >
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{row.name}</p>
            <p className="truncate text-xs text-muted">
              {labelOf(ROOM_TYPES, row.type)} · {floorName(floor)}
            </p>
          </div>
          <CardControls>
            <RowActions
              canEdit={canEditStructure}
              deleteLabel="Delete this room"
              editLabel="Change this room"
              isDense
              onDelete={() => setDeleting(row)}
              onEdit={() => openEdit(row)}
            />
          </CardControls>
        </div>

        {openNoticeByRoom.get(row.id) || (openReservationsByRoom.get(row.id) ?? []).length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {openNoticeByRoom.get(row.id) ? (
              <Countdown days={openNoticeByRoom.get(row.id).daysRemaining} />
            ) : null}
            {(openReservationsByRoom.get(row.id) ?? []).length > 0 ? (
              <Chip color="accent" size="sm" variant="soft">
                Held ×{(openReservationsByRoom.get(row.id) ?? []).length}
              </Chip>
            ) : null}
          </div>
        ) : null}

        {currentBookingByRoom.get(row.id) ? (
          <OccupantLine booking={currentBookingByRoom.get(row.id)} />
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-2">
          <StatusChip options={ROOM_STATUS} value={row.status} variant="primary" />
          <span className="shrink-0 text-xs tabular-nums text-muted">
            {row.capacity ? `${row.capacity} bed${row.capacity === 1 ? '' : 's'}` : 'No beds'}
          </span>
        </div>

        <p className="text-sm font-semibold tabular-nums">
          {row.price > 0 ? (
            formatMoney(row.price)
          ) : (
            <span className="text-xs font-normal text-muted">No price set</span>
          )}
        </p>

        {canUpdateRoomStatus ? (
          <CardControls>
            <SelectField
              ariaLabel={`Status of ${row.name}`}
              isCompact
              isDisabled={statusBusyId === row.id}
              options={ROOM_STATUS}
              value={row.status}
              onChange={(status) => changeStatus(row, status)}
            />
          </CardControls>
        ) : null}
      </StatusCard>
    )
  }

  const activeFilters = [floorFilter, typeFilter, statusFilter].filter((v) => v !== 'all').length

  const clearFilters = () => {
    setQuery('')
    setFloorFilter('all')
    setTypeFilter('all')
    setStatusFilter('all')
  }

  /*
   * An empty list means one of two things, and the page has to say which. With
   * no rooms on file at all no filter could have hidden anything, so the answer
   * is how to add the first one; otherwise something *is* there and the search
   * or a dropdown is hiding it, so the answer is a way to clear them. Telling
   * someone to "adjust the filters" on a page that has never had a room is what
   * makes an empty app feel broken.
   */
  const hasNoRooms = rooms.length === 0
  const empty = hasNoRooms
    ? {
        title: 'No rooms yet',
        description:
          floorsWithStats.length === 0
            ? 'Rooms sit on a floor, so add a floor first — then you can put rooms on it.'
            : 'Rooms are the individual spaces you let. Add the first one to start tracking it.',
        action: canEditStructure ? (
          floorsWithStats.length === 0 ? (
            <Button size="sm" variant="primary" onPress={() => navigate('/floors')}>
              Go to floors
            </Button>
          ) : (
            <Button size="sm" variant="primary" onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Add a room
            </Button>
          )
        ) : null,
      }
    : {
        title: 'No rooms match',
        description: 'Nothing here fits the search and filters you have set.',
        action: (
          <Button size="sm" variant="outline" onPress={clearFilters}>
            Clear filters
          </Button>
        ),
      }
  const roomsTaken = rows.filter((room) => room.status === 'occupied').length
  const totalBeds = rows.reduce((sum, room) => sum + (Number(room.capacity) || 0), 0)

  return (
    <>
      <PageHeader
        actions={
          canEditStructure ? (
            <Button isDisabled={floorsWithStats.length === 0} onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Add a room
            </Button>
          ) : null
        }
        eyebrow="Your building"
        icon={<IconRoom height={20} width={20} />}
        subtitle="Rooms you rent out whole, one at a time. These are not part of any apartment."
        title="Rooms"
      />

      <Card className="panel-card flex flex-col gap-4 p-4 lg:min-h-0 lg:flex-1">
        <FilterBar
          activeCount={activeFilters}
          columns="sm:grid-cols-2 lg:grid-cols-4"
          search={
            <SearchInput
              className="sm:max-w-none"
              placeholder="Search room or floor"
              value={query}
              onChange={setQuery}
            />
          }
        >
          <SelectField
            ariaLabel="Show one floor only"
            options={[{ id: 'all', label: 'All floors' }, ...floorOptions]}
            value={floorFilter}
            onChange={setFloorFilter}
          />
          <SelectField
            ariaLabel="Show one kind of room only"
            options={[{ id: 'all', label: 'All room types' }, ...ROOM_TYPES]}
            value={typeFilter}
            onChange={setTypeFilter}
          />
          <SelectField
            ariaLabel="Show free, taken or held only"
            options={[{ id: 'all', label: 'All statuses' }, ...ROOM_STATUS]}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </FilterBar>

        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Chip size="sm" variant="tertiary">
            {rows.length} rooms
          </Chip>
          <Chip size="sm" variant="tertiary">
            {totalBeds} bed{totalBeds === 1 ? '' : 's'} in them
          </Chip>
          <Chip size="sm" variant="tertiary">
            {roomsTaken} of {rows.length} taken
          </Chip>
          {canUpdateRoomStatus && !canEditStructure ? (
            <span className="text-xs">You can mark a room free, taken or held.</span>
          ) : null}
        </div>

        <div className="scroll-pane -mr-2 pr-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <DataGrid
            emptyAction={empty.action}
            emptyDescription={empty.description}
            emptyIcon={<IconRoom height={22} width={22} />}
            emptyTitle={empty.title}
            renderCard={renderCard}
            rows={rows}
          />
        </div>
      </Card>

      <FormModal
        description="Which floor it is on, what it is used for, and how many beds it has."
        dialogClassName="sm:max-w-2xl"
        icon={<IconRoom height={20} width={20} />}
        isOpen={editing !== null}
        isSubmitting={isSaving}
        size="lg"
        submitLabel={editing === 'new' ? 'Add it' : 'Save'}
        title={editing === 'new' ? 'Add a room' : 'Change this room'}
        onOpenChange={(open) => !open && setEditing(null)}
        onSubmit={save}
      >
        <FormSection description="A room belongs to a floor — never to an apartment." title="Where it is">
          <SelectField
            description="Rooms are separate from the apartments on that floor."
            error={errors.floorId}
            isRequired
            label="Which floor is it on?"
            options={floorOptions}
            placeholder="Select a floor"
            value={form.floorId}
            onChange={(v) => setForm((f) => ({ ...f, floorId: v }))}
          />
        </FormSection>

        <FormSection description="What this room is called and what it is used for." title="The room">
          <TextInput
            description="Whatever you call it day to day."
            error={errors.name}
            isRequired
            label="What do you call this room?"
            placeholder="Master bedroom"
            value={form.name}
            onChange={(v) => setForm((f) => ({ ...f, name: v }))}
          />
          <SelectField
            description="Only bedrooms can be rented out."
            label="What is it used for?"
            options={ROOM_TYPES}
            value={form.type}
            onChange={(v) => setForm((f) => ({ ...f, type: v }))}
          />
        </FormSection>

        <FormSection
          columns="sm:grid-cols-3"
          description="What it costs, and how many people fit. A kitchen or bathroom has no beds — leave that at 0."
          title="Price and beds"
        >
          <NumberInput
            description="How many people can sleep in it."
            label="Number of beds"
            maxValue={20}
            value={Number(form.capacity) || 0}
            onChange={(v) => setForm((f) => ({ ...f, capacity: v }))}
          />
          <MoneyInput
            description="What you charge for this room."
            error={errors.price}
            isRequired
            label="Price"
            value={Number(form.price) || 0}
            onChange={(v) => setForm((f) => ({ ...f, price: v }))}
          />
          <SelectField
            description="Bookings set this on their own."
            label="Is it free right now?"
            options={ROOM_STATUS}
            value={form.status}
            onChange={(v) => setForm((f) => ({ ...f, status: v }))}
          />
        </FormSection>

        <FormSection columns="grid-cols-1" title="Anything to remember">
          <TextAreaInput
            label="Anything to remember"
            placeholder="Shower is leaking, kept for a regular guest, …"
            value={form.notes}
            onChange={(v) => setForm((f) => ({ ...f, notes: v }))}
          />
        </FormSection>
      </FormModal>

      <BookingDialog
        booking={booking?.booking}
        target={booking?.target}
        onOpenChange={(isOpen) => !isOpen && setBooking(null)}
      />

      <ConfirmDialog
        body={
          <>
            <p>
              <span className="font-medium text-foreground">{deleting?.name}</span> will be removed
              from the map. This cannot be undone.
            </p>
            {cascade?.payments > 0 || cascade?.records > 0 ? (
              <p className="mt-2 tabular-nums">
                {cascade.records} booking{cascade.records === 1 ? '' : 's'} and notices ·{' '}
                <span className={cascade.payments > 0 ? 'font-medium text-danger' : ''}>
                  {cascade.payments} recorded payment{cascade.payments === 1 ? '' : 's'}
                </span>{' '}
                go with it.
              </p>
            ) : null}
          </>
        }
        busyLabel="Deleting…"
        confirmLabel="Yes, delete it"
        isBusy={isDeleting}
        isOpen={deleting !== null}
        title="Delete this room?"
        onConfirm={confirmDelete}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </>
  )
}
