import { Chip } from '@heroui/react'

import { colorOf, labelOf } from '../lib/constants'

/**
 * Renders a status id as a coloured chip using one of the option lists.
 * Tables use the quieter `soft` variant; cards use `primary` for punch.
 */
export function StatusChip({ options, value, size = 'sm', variant = 'soft' }) {
  return (
    <Chip color={colorOf(options, value)} size={size} variant={variant}>
      {labelOf(options, value)}
    </Chip>
  )
}
