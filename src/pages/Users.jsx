import { Avatar, Button, Card, toast } from '@heroui/react'
import { useMemo, useState } from 'react'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { DataGrid } from '../components/DataGrid'
import { FilterBar } from '../components/FilterBar'
import { SearchInput, SelectField, TextInput } from '../components/Fields'
import { FormModal } from '../components/FormModal'
import { IconPlus, IconUsers } from '../components/Icons'
import { PageHeader } from '../components/PageHeader'
import { RowActions } from '../components/RowActions'
import { CardControls, StatusCard } from '../components/StatusCard'
import { StatusChip } from '../components/StatusChip'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { labelOf, ROLES, USER_STATUS } from '../lib/constants'

const BLANK = {
  name: '',
  email: '',
  phone: '',
  role: 'staff',
  status: 'active',
  password: '',
}

const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

export function Users() {
  const { user: currentUser } = useAuth()
  const { users, actions } = useData()

  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')

  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)

  const [deleting, setDeleting] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return users.filter((u) => {
      const matchesQuery =
        !q ||
        [u.name, u.email, u.phone].some((field) =>
          String(field ?? '')
            .toLowerCase()
            .includes(q),
        )
      const matchesRole = roleFilter === 'all' || u.role === roleFilter
      return matchesQuery && matchesRole
    })
  }, [users, query, roleFilter])

  const openCreate = () => {
    setForm(BLANK)
    setErrors({})
    setEditing('new')
  }

  const openEdit = (account) => {
    setForm({ ...BLANK, ...account, password: '' })
    setErrors({})
    setEditing(account)
  }

  const validate = () => {
    const next = {}
    const isNew = editing === 'new'

    if (!form.name.trim()) next.name = 'Please write their name.'
    if (!form.email.trim()) {
      next.email = 'Please write an email address.'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'That does not look like an email address.'
    } else if (
      users.some(
        (u) =>
          u.email.toLowerCase() === form.email.trim().toLowerCase() &&
          u.id !== (isNew ? null : editing.id),
      )
    ) {
      next.email = 'Somebody else already uses this email.'
    }
    if (isNew && form.password.length < 8) {
      next.password = 'Pick a password with at least 8 letters or numbers.'
    } else if (!isNew && form.password && form.password.length < 8) {
      next.password = 'The new password needs at least 8 letters or numbers.'
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const base = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        role: form.role,
        status: form.status,
      }
      if (editing === 'new') {
        await actions.users.create({ ...base, password: form.password })
        toast.success(`${base.name} can now sign in.`)
      } else {
        // An empty password field means "leave the current password alone".
        const patch = form.password ? { ...base, password: form.password } : base
        await actions.users.update(editing.id, patch)
        toast.success(`${base.name} updated.`)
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
      await actions.users.remove(deleting.id)
      toast.success(`${deleting.name} removed.`)
      setDeleting(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const renderCard = (row) => (
    <StatusCard tone={row.status === 'active' ? 'success' : 'default'}>
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar className="size-9 shrink-0">
            <Avatar.Fallback>{initials(row.name)}</Avatar.Fallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">
              {row.name}
              {row.id === currentUser?.id ? (
                <span className="ml-1.5 text-[10px] text-muted">(you)</span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted">{row.email}</p>
          </div>
        </div>
        <CardControls>
          <RowActions
            deleteLabel={row.id === currentUser?.id ? 'You cannot remove yourself' : 'Remove this person'}
            editLabel="Change this person"
            isDense
            onDelete={() => {
              if (row.id === currentUser?.id) {
                toast.warning('You cannot delete the account you are signed in with.')
                return
              }
              setDeleting(row)
            }}
            onEdit={() => openEdit(row)}
          />
        </CardControls>
      </div>

      <p className="text-xs text-muted">{row.phone || 'No phone recorded'}</p>

      <div className="mt-auto flex items-center justify-between gap-2">
        <StatusChip options={USER_STATUS} value={row.status} variant="primary" />
        <span className="text-xs text-muted">{labelOf(ROLES, row.role)}</span>
      </div>
    </StatusCard>
  )

  return (
    <>
      <PageHeader
        actions={
          <Button onPress={openCreate}>
            <IconPlus height={16} width={16} />
            Add a person
          </Button>
        }
        eyebrow="Settings"
        icon={<IconUsers height={20} width={20} />}
        subtitle="The people who can open this system, and what each of them is allowed to do."
        title="Who can sign in"
      />

      <Card className="panel-card flex flex-col gap-4 p-4">
        <FilterBar
          activeCount={roleFilter === 'all' ? 0 : 1}
          columns="sm:grid-cols-2"
          search={
            <SearchInput
              className="sm:max-w-none"
              placeholder="Type a name or email"
              value={query}
              onChange={setQuery}
            />
          }
        >
          <SelectField
            ariaLabel="Show one kind of person only"
            options={[{ id: 'all', label: 'All roles' }, ...ROLES]}
            value={roleFilter}
            onChange={setRoleFilter}
          />
        </FilterBar>

        <DataGrid
          emptyAction={
            users.length === 0 ? null : (
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  setQuery('')
                  setRoleFilter('all')
                }}
              >
                Clear filters
              </Button>
            )
          }
          emptyDescription={
            users.length === 0
              ? 'Add the people who help you run the building, and choose what each of them may do.'
              : 'Nobody here fits the search and filters you have set.'
          }
          emptyIcon={<IconUsers height={22} width={22} />}
          emptyTitle={users.length === 0 ? 'Nobody yet' : 'No people match'}
          renderCard={renderCard}
          rows={rows}
        />
      </Card>

      <Card className="p-4" variant="secondary">
        <p className="text-sm font-medium">What each role can do</p>
        <ul className="mt-2 flex flex-col gap-1.5 text-sm text-muted">
          <li>
            <span className="font-medium text-foreground">Administrator</span> — everything,
            including user accounts.
          </li>
          <li>
            <span className="font-medium text-foreground">Property manager</span> — floors,
            apartments and rooms.
          </li>
          <li>
            <span className="font-medium text-foreground">Staff</span> — updates room status only.
          </li>
          <li>
            <span className="font-medium text-foreground">Viewer</span> — read-only access.
          </li>
        </ul>
      </Card>

      <FormModal
        description="What you pick under Role decides what this person can change."
        icon={<IconUsers height={20} width={20} />}
        isOpen={editing !== null}
        isSubmitting={isSaving}
        size="lg"
        submitLabel={editing === 'new' ? 'Add them' : 'Save'}
        title={editing === 'new' ? 'Add a person' : 'Change this person'}
        onOpenChange={(open) => !open && setEditing(null)}
        onSubmit={save}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInput
            autoFocus
            error={errors.name}
            isRequired
            label="Their full name"
            placeholder="Amina Okafor"
            value={form.name}
            onChange={(v) => setForm((f) => ({ ...f, name: v }))}
          />
          <TextInput
            error={errors.email}
            isRequired
            label="Email they sign in with"
            placeholder="amina@estate.app"
            type="email"
            value={form.email}
            onChange={(v) => setForm((f) => ({ ...f, email: v }))}
          />
          <TextInput
            label="Phone number"
            placeholder="+1 555 0100"
            value={form.phone}
            onChange={(v) => setForm((f) => ({ ...f, phone: v }))}
          />
          <TextInput
            description={
              editing === 'new' ? 'At least 6 characters.' : 'Leave blank to keep the current one.'
            }
            error={errors.password}
            isRequired={editing === 'new'}
            label="Password"
            placeholder="••••••••"
            type="password"
            value={form.password}
            onChange={(v) => setForm((f) => ({ ...f, password: v }))}
          />
          <SelectField
            label="What can they do?"
            options={ROLES}
            value={form.role}
            onChange={(v) => setForm((f) => ({ ...f, role: v }))}
          />
          <SelectField
            label="Can they sign in?"
            options={USER_STATUS}
            value={form.status}
            onChange={(v) => setForm((f) => ({ ...f, status: v }))}
          />
        </div>
      </FormModal>

      <ConfirmDialog
        body={
          <p>
            <span className="font-medium text-foreground">{deleting?.name}</span> will lose access
            immediately. This cannot be undone.
          </p>
        }
        busyLabel="Deleting…"
        confirmLabel="Yes, remove them"
        isBusy={isDeleting}
        isOpen={deleting !== null}
        title="Remove this person?"
        onConfirm={confirmDelete}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </>
  )
}
