import { Button, Card, Chip, toast } from '@heroui/react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { DataGrid } from '../components/DataGrid'
import {
  MoneyInput,
  SearchInput,
  SelectField,
  TextAreaInput,
  TextInput,
} from '../components/Fields'
import { FilterBar } from '../components/FilterBar'
import { FormModal, FormSection } from '../components/FormModal'
import { IconApartment, IconPlus, IconUser } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { RowActions } from '../components/RowActions'
import { BookingDialog } from '../components/BookingDialog'
import { CardControls, StatusCard } from '../components/StatusCard'
import { StatusChip } from '../components/StatusChip'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { useCascade } from '../hooks/useCascade'
import { APARTMENT_STATUS, APARTMENT_TYPES, colorOf, labelOf } from '../lib/constants'
import { describeDays, floorName, formatMoney, occupancyLabel } from '../lib/format'

const BLANK = {
  floorId: '',
  number: '',
  type: '1br',
  price: 0,
  status: 'available',
  notes: '',
}

/** Names the customer holding a unit, and how long they have it for. */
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

export function Apartments() {
  const { canEditStructure } = useAuth()
  const navigate = useNavigate()
  const {
    floorsWithStats,
    apartments,
    floorById,
    actions,
    openReservationsByApartment,
    currentBookingByApartment,
  } = useData()

  const [query, setQuery] = useState('')
  const [floorFilter, setFloorFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [booking, setBooking] = useState(null)

  /** Clicking a unit card books the whole apartment, or reopens its booking. */
  const openBooking = (apartment) => {
    const existing = (openReservationsByApartment.get(apartment.id) ?? [])[0]
    setBooking({
      booking: existing,
      target: {
        scope: 'apartment',
        id: apartment.id,
        title: `Apartment ${apartment.number}`,
        subtitle: `The whole apartment · ${floorName(floorById.get(apartment.floorId))}`,
        price: Number(apartment.price) || 0,
      },
    })
  }

  const floorOptions = floorsWithStats.map((f) => ({ id: f.id, label: floorName(f) }))

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return apartments.filter((a) => {
      const floor = floorById.get(a.floorId)
      const matchesQuery =
        !q ||
        [a.number, floorName(floor), labelOf(APARTMENT_TYPES, a.type)].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        )
      const matchesFloor = floorFilter === 'all' || a.floorId === floorFilter
      const matchesStatus = statusFilter === 'all' || a.status === statusFilter
      return matchesQuery && matchesFloor && matchesStatus
    })
  }, [apartments, floorById, query, floorFilter, statusFilter])

  const openCreate = () => {
    const defaultFloor = floorFilter !== 'all' ? floorFilter : (floorsWithStats[0]?.id ?? '')
    setForm({ ...BLANK, floorId: defaultFloor })
    setErrors({})
    setEditing('new')
  }

  const openEdit = (apartment) => {
    setForm({ ...BLANK, ...apartment })
    setErrors({})
    setEditing(apartment)
  }

  const validate = () => {
    const next = {}
    const currentId = editing === 'new' ? null : editing?.id

    if (!form.floorId) next.floorId = 'Pick the floor this unit sits on.'
    if (!form.number.trim()) {
      next.number = 'A unit number is required.'
    } else if (
      apartments.some(
        (a) =>
          a.floorId === form.floorId &&
          a.number.trim().toLowerCase() === form.number.trim().toLowerCase() &&
          a.id !== currentId,
      )
    ) {
      next.number = 'That unit number already exists on this floor.'
    }

    // Every unit is let for money, so it cannot be saved without a price.
    if (!(Number(form.price) > 0)) next.price = 'Set what this apartment costs.'

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const payload = {
        floorId: form.floorId,
        number: form.number.trim(),
        type: form.type,
        price: Number(form.price) || 0,
        status: form.status,
        notes: form.notes.trim(),
      }
      if (editing === 'new') {
        await actions.apartments.create(payload)
        toast.success(`Apartment ${payload.number} added.`)
      } else {
        await actions.apartments.update(editing.id, payload)
        toast.success(`Apartment ${payload.number} saved.`)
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
      await actions.apartments.remove(deleting.id)
      toast.success('Apartment removed.')
      setDeleting(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const cascade = useCascade('apartments', deleting)

  const renderCard = (row) => {
    return (
      <StatusCard
        openLabel={`Book apartment ${row.number}`}
        title={row.notes}
        tone={colorOf(APARTMENT_STATUS, row.status)}
        onOpen={canEditStructure ? () => openBooking(row) : undefined}
      >
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{row.number}</p>
            <p className="truncate text-xs text-muted">{labelOf(APARTMENT_TYPES, row.type)}</p>
          </div>
          <CardControls>
            <RowActions
              canEdit={canEditStructure}
              deleteLabel="Delete this apartment"
              editLabel="Change this apartment"
              isDense
              onDelete={() => setDeleting(row)}
              onEdit={() => openEdit(row)}
            />
          </CardControls>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Chip size="sm" variant="tertiary">
            {floorName(floorById.get(row.floorId))}
          </Chip>
          <StatusChip options={APARTMENT_STATUS} value={row.status} variant="primary" />
        </div>

        {currentBookingByApartment.get(row.id) ? (
          <OccupantLine booking={currentBookingByApartment.get(row.id)} />
        ) : (
          <p className="text-xs text-muted">Nobody in it yet</p>
        )}

        <p className="mt-auto text-sm font-semibold tabular-nums">
          {row.price > 0 ? (
            formatMoney(row.price)
          ) : (
            <span className="text-xs font-normal text-muted">No price set</span>
          )}
        </p>
      </StatusCard>
    )
  }

  const activeFilters = [floorFilter, statusFilter].filter((v) => v !== 'all').length

  const clearFilters = () => {
    setQuery('')
    setFloorFilter('all')
    setStatusFilter('all')
  }

  /* Nothing on file at all, or a filter hiding what is — see `Rooms`. */
  const hasNoApartments = apartments.length === 0
  const empty = hasNoApartments
    ? {
        title: 'No apartments yet',
        description:
          floorsWithStats.length === 0
            ? 'Apartments are assigned to a floor, so add a floor first.'
            : 'An apartment is a whole unit you let in one go. Add the first one to start tracking it.',
        action: canEditStructure ? (
          floorsWithStats.length === 0 ? (
            <Button size="sm" variant="primary" onPress={() => navigate('/floors')}>
              Go to floors
            </Button>
          ) : (
            <Button size="sm" variant="primary" onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Add an apartment
            </Button>
          )
        ) : null,
      }
    : {
        title: 'No apartments match',
        description: 'Nothing here fits the search and filters you have set.',
        action: (
          <Button size="sm" variant="outline" onPress={clearFilters}>
            Clear filters
          </Button>
        ),
      }

  return (
    <>
      <PageHeader
        actions={
          canEditStructure ? (
            <Button isDisabled={floorsWithStats.length === 0} onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Add an apartment
            </Button>
          ) : null
        }
        eyebrow="Your building"
        icon={<IconApartment height={20} width={20} />}
        subtitle="Whole apartments you rent to one person. The rooms on the same floor are counted separately."
        title="Apartments"
      />

      <Card className="panel-card flex flex-col gap-4 p-4 lg:min-h-0 lg:flex-1">
        <FilterBar
          activeCount={activeFilters}
          search={
            <SearchInput
              className="sm:max-w-none"
              placeholder="Search unit or type"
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
            ariaLabel="Show free, taken or held only"
            options={[{ id: 'all', label: 'All statuses' }, ...APARTMENT_STATUS]}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </FilterBar>

        <div className="scroll-pane -mr-2 pr-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <DataGrid
            emptyAction={empty.action}
            emptyDescription={empty.description}
            emptyIcon={<IconApartment height={22} width={22} />}
            emptyTitle={empty.title}
            renderCard={renderCard}
            rows={rows}
          />
        </div>
      </Card>

      <FormModal
        description="Which floor it is on, what kind it is, and whether someone can take it."
        icon={<IconApartment height={20} width={20} />}
        isOpen={editing !== null}
        isSubmitting={isSaving}
        size="lg"
        submitLabel={editing === 'new' ? 'Add it' : 'Save'}
        title={editing === 'new' ? 'Add an apartment' : 'Change this apartment'}
        onOpenChange={(open) => !open && setEditing(null)}
        onSubmit={save}
      >
        <FormSection description="Two apartments on the same floor cannot share a number." title="Where it is">
          <SelectField
            error={errors.floorId}
            isRequired
            label="Which floor is it on?"
            options={floorOptions}
            placeholder="Select a floor"
            value={form.floorId}
            onChange={(v) => setForm((f) => ({ ...f, floorId: v }))}
          />
          <TextInput
            error={errors.number}
            isRequired
            label="Apartment number"
            placeholder="101"
            value={form.number}
            onChange={(v) => setForm((f) => ({ ...f, number: v }))}
          />
        </FormSection>

        <FormSection title="What kind of apartment">
          <SelectField
            label="What kind of apartment?"
            options={APARTMENT_TYPES}
            value={form.type}
            onChange={(v) => setForm((f) => ({ ...f, type: v }))}
          />
          <MoneyInput
            description="What you charge for the whole apartment."
            error={errors.price}
            isRequired
            label="Price"
            value={Number(form.price) || 0}
            onChange={(v) => setForm((f) => ({ ...f, price: v }))}
          />
          <SelectField
            label="Is it free right now?"
            options={APARTMENT_STATUS}
            value={form.status}
            onChange={(v) => setForm((f) => ({ ...f, status: v }))}
          />
        </FormSection>

        <FormSection columns="grid-cols-1" title="Anything to remember">
          <TextAreaInput
            label="Anything to remember"
            placeholder="Recently refurbished, corner unit, …"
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
          cascade ? (
            <>
              <p>
                Apartment <span className="font-medium text-foreground">{deleting?.number}</span>{' '}
                will be deleted. The rooms on that floor are separate, so they stay.
              </p>
              {cascade.records > 0 ? (
                <p className="mt-2 tabular-nums">
                  {cascade.records} booking{cascade.records === 1 ? '' : 's'} for it will go too
                </p>
              ) : null}
            </>
          ) : null
        }
        busyLabel="Deleting…"
        confirmLabel="Yes, delete it"
        isBusy={isDeleting}
        isOpen={deleting !== null}
        title="Delete this apartment?"
        onConfirm={confirmDelete}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </>
  )
}
