import { Button, Card, toast } from '@heroui/react'
import { useMemo, useState } from 'react'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { Countdown } from '../components/Countdown'
import { DataGrid } from '../components/DataGrid'
import { FilterBar } from '../components/FilterBar'
import { DateInput, SearchInput, SelectField, TextAreaInput, TextInput } from '../components/Fields'
import { FormModal, FormSection } from '../components/FormModal'
import { IconLogout, IconPlus } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { RowActions } from '../components/RowActions'
import { StatCard } from '../components/StatCard'
import { StatusCard } from '../components/StatusCard'
import { StatusChip } from '../components/StatusChip'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { NOTICE_STATUS } from '../lib/constants'
import { floorName, formatDate, toDateInput, urgencyTone } from '../lib/format'

const BLANK = {
  roomId: '',
  occupantName: '',
  noticeDate: '',
  moveOutDate: '',
  status: 'active',
  notes: '',
}

export function Notices() {
  const { canEditStructure } = useAuth()
  const { rooms, noticesWithContext, floorOf, actions } = useData()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const [movingOut, setMovingOut] = useState(null)
  const [isMovingOut, setIsMovingOut] = useState(false)

  /** "Room A · Second floor" so a room is identifiable in one line. */
  const roomLabel = (room) => {
    if (!room) return 'Unknown room'
    return `${room.name} · ${floorName(floorOf(room))}`
  }

  const roomOptions = useMemo(
    () => rooms.map((room) => ({ id: room.id, label: room.name, hint: roomLabel(room) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rooms, floorOf],
  )

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return noticesWithContext
      .filter((notice) => {
        const matchesQuery =
          !q ||
          [notice.occupantName, notice.room?.name, notice.notes].some((field) =>
            String(field ?? '')
              .toLowerCase()
              .includes(q),
          )
        const matchesStatus = statusFilter === 'all' || notice.status === statusFilter
        return matchesQuery && matchesStatus
      })
      .sort((a, b) => (a.daysRemaining ?? 9e9) - (b.daysRemaining ?? 9e9))
  }, [noticesWithContext, query, statusFilter])

  const openCreate = () => {
    setForm({ ...BLANK, noticeDate: toDateInput(), roomId: rooms[0]?.id ?? '' })
    setErrors({})
    setEditing('new')
  }

  const openEdit = (notice) => {
    setForm({ ...BLANK, ...notice })
    setErrors({})
    setEditing(notice)
  }

  const validate = () => {
    const next = {}
    if (!form.roomId) next.roomId = 'Pick the room being vacated.'
    if (!form.moveOutDate) next.moveOutDate = 'A move-out date is required.'
    else if (form.noticeDate && form.moveOutDate < form.noticeDate) {
      next.moveOutDate = 'The move-out date cannot be before the notice was given.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const payload = {
        roomId: form.roomId,
        occupantName: form.occupantName.trim(),
        noticeDate: form.noticeDate || toDateInput(),
        moveOutDate: form.moveOutDate,
        status: form.status,
        notes: form.notes.trim(),
      }
      if (editing === 'new') {
        await actions.notices.create(payload)
        toast.success('Saved.')
      } else {
        await actions.notices.update(editing.id, payload)
        toast.success('Changes saved.')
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
      await actions.notices.remove(deleting.id)
      toast.success('Deleted.')
      setDeleting(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const confirmMoveOut = async () => {
    setIsMovingOut(true)
    try {
      await actions.notices.completeMoveOut(movingOut.id)
      toast.success(`${movingOut.room?.name ?? 'The room'} is free again.`)
      setMovingOut(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsMovingOut(false)
    }
  }

  const renderCard = (row) => (
    <StatusCard
      title={row.notes}
      tone={row.isOpen ? urgencyTone(row.daysRemaining) : 'default'}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">
            {row.occupantName || 'Unnamed occupant'}
          </p>
          <p className="truncate text-xs text-muted">{roomLabel(row.room)}</p>
        </div>
        <RowActions
          canEdit={canEditStructure}
          deleteLabel="Delete this"
          editLabel="Change this"
          isDense
          onDelete={() => setDeleting(row)}
          onEdit={() => openEdit(row)}
        />
      </div>

      <div className="mt-auto flex items-center justify-between gap-2">
        <StatusChip options={NOTICE_STATUS} value={row.status} variant="primary" />
        {row.isOpen ? <Countdown days={row.daysRemaining} /> : null}
      </div>

      <p className="text-xs text-muted">Leaves on {formatDate(row.moveOutDate)}</p>

      {row.isOpen && canEditStructure ? (
        <Button fullWidth size="sm" variant="outline" onPress={() => setMovingOut(row)}>
          <IconLogout height={14} width={14} />
          They have left
        </Button>
      ) : null}
    </StatusCard>
  )

  const open = noticesWithContext.filter((n) => n.isOpen)
  const overdue = open.filter((n) => n.daysRemaining !== null && n.daysRemaining < 0).length
  const thisWeek = open.filter(
    (n) => n.daysRemaining !== null && n.daysRemaining >= 0 && n.daysRemaining <= 7,
  ).length

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
  }

  /*
   * Nothing on file at all, or a filter hiding what is. The status filter
   * starts on "active", so a page with none open but several completed is the
   * filtered case, not the empty one — and must offer a way to see them.
   */
  const hasNoNotices = noticesWithContext.length === 0
  const empty = hasNoNotices
    ? {
        title: 'Nobody is leaving',
        description: rooms.length === 0
          ? 'Notices are attached to a room, so add some rooms first.'
          : 'When someone tells you they are moving out, write it down here so the room can be re-let in time.',
        action:
          canEditStructure && rooms.length > 0 ? (
            <Button size="sm" variant="primary" onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Someone is leaving
            </Button>
          ) : null,
      }
    : {
        title: 'No notices match',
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
            <Button isDisabled={rooms.length === 0} onPress={openCreate}>
              <IconPlus height={16} width={16} />
              Someone is leaving
            </Button>
          ) : null
        }
        eyebrow="People"
        icon={<IconLogout height={20} width={20} />}
        subtitle="People who told you they are leaving, the day they go, and how many days are left."
        title="Moving out"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="People leaving" tone="accent" value={open.length} />
        <StatCard
          hint="Move-outs in the next 7 days"
          label="Gone within 7 days"
          tone="warning"
          value={thisWeek}
        />
        <StatCard
          hint="Past the move-out date"
          label="Should have left already"
          tone={overdue > 0 ? 'danger' : 'default'}
          value={overdue}
        />
      </div>

      <Card className="panel-card flex flex-col gap-4 p-4">
        <FilterBar
          activeCount={statusFilter === 'active' ? 0 : 1}
          columns="sm:grid-cols-2"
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
            ariaLabel="Show one kind only"
            options={[{ id: 'all', label: 'All notices' }, ...NOTICE_STATUS]}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </FilterBar>

        <DataGrid
          emptyAction={empty.action}
          emptyDescription={empty.description}
          emptyIcon={<IconLogout height={22} width={22} />}
          emptyTitle={empty.title}
          renderCard={renderCard}
          rows={rows}
        />
      </Card>

      <FormModal
        description="Write down when someone is leaving, so you know when the room is free again."
        icon={<IconLogout height={20} width={20} />}
        isOpen={editing !== null}
        isSubmitting={isSaving}
        size="lg"
        submitLabel={editing === 'new' ? 'Save it' : 'Save'}
        title={editing === 'new' ? 'Someone is leaving' : 'Change this'}
        onOpenChange={(open_) => !open_ && setEditing(null)}
        onSubmit={save}
      >
        <FormSection columns="grid-cols-1" title="Who is leaving?">
          <SelectField
            error={errors.roomId}
            isRequired
            label="Which room are they in?"
            options={roomOptions}
            placeholder="Pick a room"
            value={form.roomId}
            onChange={(v) => setForm((f) => ({ ...f, roomId: v }))}
          />
          <TextInput
            label="Their name"
            placeholder="Peter Njoroge"
            value={form.occupantName}
            onChange={(v) => setForm((f) => ({ ...f, occupantName: v }))}
          />
        </FormSection>

        <FormSection description="The days-left count starts from today." title="When?">
          <DateInput
            label="Day they told you"
            value={form.noticeDate}
            onChange={(v) => setForm((f) => ({ ...f, noticeDate: v }))}
          />
          <DateInput
            error={errors.moveOutDate}
            isRequired
            label="Day they leave"
            value={form.moveOutDate}
            onChange={(v) => setForm((f) => ({ ...f, moveOutDate: v }))}
          />
          <SelectField
            className="sm:col-span-2"
            label="How is it going?"
            options={NOTICE_STATUS}
            value={form.status}
            onChange={(v) => setForm((f) => ({ ...f, status: v }))}
          />
        </FormSection>

        <FormSection columns="grid-cols-1" title="Anything to remember">
          <TextAreaInput
            label="Anything to remember"
            placeholder="Moving for work, still has a key, …"
            value={form.notes}
            onChange={(v) => setForm((f) => ({ ...f, notes: v }))}
          />
        </FormSection>
      </FormModal>

      <ConfirmDialog
        body={
          <p>
            This removes the notice for{' '}
            <span className="font-medium text-foreground">
              {deleting?.occupantName || 'this occupant'}
            </span>
            . The room itself is untouched.
          </p>
        }
        busyLabel="Deleting…"
        confirmLabel="Yes, delete it"
        isBusy={isDeleting}
        isOpen={deleting !== null}
        title="Delete this?"
        onConfirm={confirmDelete}
        onOpenChange={(open_) => !open_ && setDeleting(null)}
      />

      <ConfirmDialog
        body={
          <>
            <p>
              This says{' '}
              <span className="font-medium text-foreground">
                {movingOut?.occupantName || 'this person'}
              </span>{' '}
              has gone, and frees up{' '}
              <span className="font-medium text-foreground">{movingOut?.room?.name}</span>.
            </p>
            <p className="mt-2">
              The room becomes free again — unless someone else has already booked it.
            </p>
          </>
        }
        busyLabel="Updating…"
        confirmLabel="Yes, they left"
        icon={<IconLogout height={18} width={18} />}
        isBusy={isMovingOut}
        isOpen={movingOut !== null}
        title="Have they left?"
        tone="accent"
        onConfirm={confirmMoveOut}
        onOpenChange={(open_) => !open_ && setMovingOut(null)}
      />
    </>
  )
}
