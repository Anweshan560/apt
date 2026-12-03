import { Chip } from '@heroui/react'

import { describeDays, urgencyTone } from '../lib/format'

/**
 * A days-remaining chip that colours itself by urgency: overdue is red,
 * within a week amber, further out calm.
 */
export function Countdown({ days, overdueLabel = 'overdue', size = 'sm', variant = 'soft' }) {
  if (days === null || days === undefined) {
    return <span className="text-xs text-muted">—</span>
  }

  const label = days < 0 ? `${Math.abs(days)}d ${overdueLabel}` : describeDays(days)

  return (
    <Chip color={urgencyTone(days)} size={size} variant={variant}>
      {label}
    </Chip>
  )
}
