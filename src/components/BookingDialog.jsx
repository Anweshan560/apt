import { toast } from '@heroui/react'
import { useEffect, useState } from 'react'

import { DateInput, MoneyInput, NumberInput, SelectField, TextAreaInput, TextInput } from './Fields'
import { FormModal, FormSection } from './FormModal'
import { IconWallet } from './Icons'
import { useData } from '../context/DataContext'
import { DURATION_MODES, isOpenEnded, RESERVATION_STATUS } from '../lib/constants'
import { formatMoney, toDateInput } from '../lib/format'

const BLANK = {
  guestName: '',
  phone: '',
  expectedMoveIn: '',
  durationMode: 'until',
  untilDate: '',
  hours: 12,
  totalAmount: 0,
  paidAmount: 0,
  status: 'held',
  notes: '',
}

/**
 * Books a room or a whole apartment for a named customer.
 *
 * `target` is `{ scope: 'room' | 'apartment', id, title, subtitle }`, and
 * `booking` is an existing record when an occupied card is reopened to edit it.
 */
export function BookingDialog({ target, booking, onOpenChange }) {
  const { actions } = useData()

  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [isSaving, setSaving] = useState(false)

  const isOpen = Boolean(target)
  const isEdit = Boolean(booking)

  useEffect(() => {
    if (!target) return
    setErrors({})
    setForm(
      booking
        ? {
            ...BLANK,
            ...booking,
            totalAmount: booking.total ?? booking.totalAmount ?? booking.advanceAmount ?? 0,
            durationMode: booking.durationMode ?? 'until',
          }
        : {
            ...BLANK,
            expectedMoveIn: toDateInput(),
            // Start from the price on the room or apartment; it can be changed.
            totalAmount: Number(target.price) || 0,
          },
    )
  }, [target, booking])

  const total = Number(form.totalAmount) || 0
  const paid = Number(form.paidAmount) || 0
  const due = Math.max(total - paid, 0)

  const validate = () => {
    const next = {}
    if (!form.guestName.trim()) next.guestName = 'Write down who is taking it.'
    if (!form.expectedMoveIn) next.expectedMoveIn = 'Pick the day they move in.'
    if (form.durationMode === 'until') {
      if (!form.untilDate) next.untilDate = 'Pick the last day of their stay.'
      else if (form.untilDate < form.expectedMoveIn) {
        next.untilDate = 'They cannot leave before they arrive.'
      }
    } else if (form.durationMode === 'hours' && !(Number(form.hours) > 0)) {
      next.hours = 'Say how many hours they need it for.'
    }
    // "Until further notice" has no end to check — that is the whole point.
    if (paid > total) next.paidAmount = 'They cannot pay more than the total.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const payload = {
        scope: target.scope,
        roomId: target.scope === 'room' ? target.id : undefined,
        apartmentId: target.scope === 'apartment' ? target.id : undefined,
        guestName: form.guestName.trim(),
        phone: form.phone.trim(),
        expectedMoveIn: form.expectedMoveIn,
        durationMode: form.durationMode,
        untilDate: form.durationMode === 'until' ? form.untilDate : '',
        hours: form.durationMode === 'hours' ? Number(form.hours) || 0 : 0,
        totalAmount: total,
        paidAmount: paid,
        status: form.status,
        notes: form.notes.trim(),
      }

      if (isEdit) {
        await actions.reservations.update(booking.id, payload)
        toast.success(`Booking for ${payload.guestName} updated.`)
      } else {
        await actions.reservations.create(payload)
        toast.success(`${target.title} is held for ${payload.guestName}.`)
      }
      onOpenChange(false)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormModal
      description={target ? `${target.title} · ${target.subtitle}` : undefined}
      icon={<IconWallet height={20} width={20} />}
      isOpen={isOpen}
      isSubmitting={isSaving}
      size="lg"
      submitLabel={isEdit ? 'Save' : 'Book it'}
      title={isEdit ? 'Change this booking' : 'Book this ' + (target?.scope ?? 'room')}
      onOpenChange={onOpenChange}
      onSubmit={save}
    >
      <FormSection description="The person taking it." title="Who is it for?">
        <TextInput
          autoFocus
          error={errors.guestName}
          isRequired
          label="Their name"
          placeholder="Faith Chebet"
          value={form.guestName}
          onChange={(v) => setForm((f) => ({ ...f, guestName: v }))}
        />
        <TextInput
          label="Phone number"
          placeholder="+1 555 0140"
          value={form.phone}
          onChange={(v) => setForm((f) => ({ ...f, phone: v }))}
        />
      </FormSection>

      <FormSection description="When they arrive and how long they stay." title="How long?">
        <DateInput
          error={errors.expectedMoveIn}
          isRequired
          label="Day they move in"
          value={form.expectedMoveIn}
          onChange={(v) => setForm((f) => ({ ...f, expectedMoveIn: v }))}
        />
        <SelectField
          label="How long are they staying?"
          options={DURATION_MODES}
          value={form.durationMode}
          onChange={(v) => setForm((f) => ({ ...f, durationMode: v }))}
        />

        {form.durationMode === 'until' ? (
          <DateInput
            error={errors.untilDate}
            isRequired
            label="Last day of the stay"
            value={form.untilDate}
            onChange={(v) => setForm((f) => ({ ...f, untilDate: v }))}
          />
        ) : null}

        {form.durationMode === 'hours' ? (
          <NumberInput
            description="Counted from when they arrive."
            error={errors.hours}
            label="How many hours?"
            maxValue={720}
            minValue={1}
            value={Number(form.hours) || 0}
            onChange={(v) => setForm((f) => ({ ...f, hours: v }))}
          />
        ) : null}

        {/*
          Nothing to fill in for an open stay, so the slot the date or the hours
          would have taken says what will happen instead.
        */}
        {isOpenEnded(form) ? (
          <div className="flex flex-col justify-center rounded-xl border border-border/60 bg-surface-secondary px-3 py-2.5">
            <p className="text-xs font-medium">No end date</p>
            <p className="mt-0.5 text-xs text-muted">
              It stays taken until you free it yourself. Nothing will release it on its own.
            </p>
          </div>
        ) : null}

        <SelectField
          label="How sure are they?"
          options={RESERVATION_STATUS}
          value={form.status}
          onChange={(v) => setForm((f) => ({ ...f, status: v }))}
        />
      </FormSection>

      <FormSection description="What they agreed to pay, and what they have handed over." title="Money">
        <MoneyInput
          label="Total price agreed"
          value={total}
          onChange={(v) => setForm((f) => ({ ...f, totalAmount: v }))}
        />
        <MoneyInput
          error={errors.paidAmount}
          label="Paid so far"
          maxValue={total}
          value={paid}
          onChange={(v) => setForm((f) => ({ ...f, paidAmount: v }))}
        />

        {/* The figure the customer actually asks about. */}
        <div
          className={`tone-card sm:col-span-2 flex items-center justify-between gap-3 rounded-xl py-3.5 pl-[1.125rem] pr-3.5 ${
            due > 0 ? 'tone-danger' : 'tone-success'
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Still to pay
            </p>
            <p className="mt-0.5 text-xs text-muted">
              They have paid {formatMoney(paid)} of {formatMoney(total)}
            </p>
          </div>
          <p className="text-2xl font-semibold tabular-nums">{formatMoney(due)}</p>
        </div>
      </FormSection>

      <FormSection columns="grid-cols-1" title="Anything to remember">
        <TextAreaInput
          label="Anything to remember"
          placeholder="Will pay the rest on arrival, coming late at night, …"
          value={form.notes}
          onChange={(v) => setForm((f) => ({ ...f, notes: v }))}
        />
      </FormSection>
    </FormModal>
  )
}
