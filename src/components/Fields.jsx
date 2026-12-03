/**
 * Thin form-field wrappers over HeroUI so every page composes the same
 * label / control / error stack instead of repeating the primitives.
 */

import {
  Description,
  FieldError,
  Input,
  Label,
  ListBox,
  NumberField,
  SearchField,
  Select,
  TextArea,
  TextField,
} from '@heroui/react'

import { CURRENCY } from '../lib/constants'
import { toMajor, toMinor } from '../lib/format'

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  description,
  error,
  isRequired,
  autoFocus,
  autoComplete,
  className = '',
}) {
  return (
    <TextField
      className={`flex flex-col gap-1.5 ${className}`}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      type={type}
      value={value ?? ''}
      onChange={onChange}
    >
      <Label>{label}</Label>
      <Input autoComplete={autoComplete} autoFocus={autoFocus} placeholder={placeholder} />
      {description ? <Description>{description}</Description> : null}
      <FieldError>{error}</FieldError>
    </TextField>
  )
}

/** Native date control — a move-out date is a calendar day, not an instant. */
export function DateInput({ label, value, onChange, description, error, isRequired, className = '' }) {
  return (
    <TextInput
      className={className}
      description={description}
      error={error}
      isRequired={isRequired}
      label={label}
      type="date"
      value={value}
      onChange={onChange}
    />
  )
}

export function TextAreaInput({ label, value, onChange, placeholder, rows = 3, className = '' }) {
  return (
    <TextField
      className={`flex flex-col gap-1.5 ${className}`}
      value={value ?? ''}
      onChange={onChange}
    >
      <Label>{label}</Label>
      <TextArea placeholder={placeholder} rows={rows} />
    </TextField>
  )
}

export function NumberInput({
  label,
  value,
  onChange,
  minValue = 0,
  maxValue,
  description,
  error,
  className = '',
}) {
  return (
    <NumberField
      className={`flex flex-col gap-1.5 ${className}`}
      isInvalid={Boolean(error)}
      maxValue={maxValue}
      minValue={minValue}
      value={Number.isFinite(value) ? value : 0}
      onChange={onChange}
    >
      <Label>{label}</Label>
      <NumberField.Group>
        <NumberField.DecrementButton />
        <NumberField.Input />
        <NumberField.IncrementButton />
      </NumberField.Group>
      {description ? <Description>{description}</Description> : null}
      <FieldError>{error}</FieldError>
    </NumberField>
  )
}

/** Number field that formats as currency while it is being read. */
export function MoneyInput({
  label,
  value,
  onChange,
  description,
  error,
  isRequired,
  minValue = 0,
  maxValue,
  className = '',
}) {
  return (
    <NumberField
      className={`flex flex-col gap-1.5 ${className}`}
      formatOptions={{ style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 }}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      maxValue={maxValue}
      minValue={minValue}
      step={500}
      /*
       * The field speaks whole currency units, because that is what a person
       * types. Everything past this component is minor units.
       */
      value={toMajor(value)}
      onChange={(major) => onChange(toMinor(major))}
    >
      <Label>{label}</Label>
      <NumberField.Group>
        <NumberField.DecrementButton />
        <NumberField.Input />
        <NumberField.IncrementButton />
      </NumberField.Group>
      {description ? <Description>{description}</Description> : null}
      <FieldError>{error}</FieldError>
    </NumberField>
  )
}

/**
 * The status dot. Written out per tone so Tailwind can see every class it
 * must ship.
 */
const DOTS = {
  success: 'bg-success',
  danger: 'bg-danger',
  warning: 'bg-warning',
  accent: 'bg-accent',
  default: 'bg-border-tertiary',
}

/**
 * `options` is a list of `{ id, label, hint?, color? }`.
 * The selected key is always a string, which keeps entity ids round-tripping cleanly.
 *
 * An option list that carries colours — every status list does — is drawn with
 * a colour dot against each row, and the closed trigger shows the dot for
 * whatever is selected. That is the whole reason to open a status menu: to see
 * free against taken at a glance, rather than reading four words. Lists with no
 * colours (floors, roles) are unchanged.
 *
 * The dot is drawn for *every* row once any row has one, so the labels stay on
 * one left edge — the "All statuses" entry a filter prepends gets a neutral dot
 * rather than a ragged indent.
 */
export function SelectField({
  label,
  ariaLabel,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  description,
  error,
  isRequired,
  isDisabled,
  isCompact = false,
  className = '',
}) {
  const isToned = options.some((option) => option.color)

  return (
    <Select
      aria-label={label ? undefined : ariaLabel}
      className={`flex flex-col gap-1.5 ${isCompact ? 'select-compact' : ''} ${className}`}
      isDisabled={isDisabled}
      isInvalid={Boolean(error)}
      isRequired={isRequired}
      placeholder={placeholder}
      selectedKey={value ?? null}
      onSelectionChange={(key) => onChange(key === null ? '' : String(key))}
    >
      {label ? <Label>{label}</Label> : null}
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((option) => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
              <span className="flex min-w-0 items-center gap-2.5">
                {isToned ? (
                  <span
                    className={`select-dot ${DOTS[option.color] ?? DOTS.default}`}
                    aria-hidden
                  />
                ) : null}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{option.label}</span>
                  {option.hint ? (
                    <span className="select-option-hint text-xs text-muted">{option.hint}</span>
                  ) : null}
                </span>
              </span>
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
      {description ? <Description>{description}</Description> : null}
      <FieldError>{error}</FieldError>
    </Select>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <SearchField
      aria-label={placeholder}
      className={`w-full sm:max-w-xs ${className}`}
      value={value}
      onChange={onChange}
    >
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input placeholder={placeholder} />
        <SearchField.ClearButton />
      </SearchField.Group>
    </SearchField>
  )
}
