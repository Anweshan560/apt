import { Button } from '@heroui/react'
import { useState } from 'react'

import { IconFilter } from './Icons'

/**
 * The search box and the dropdowns that narrow a list.
 *
 * On a wide screen everything sits in one grid, exactly as it reads on paper:
 * search first, then each filter. On a phone that grid would be four stacked
 * controls — most of the screen spent on filters before a single record is
 * visible — so below `sm` only the search box and a "Filters" button are shown,
 * and the dropdowns unfold underneath when asked for.
 *
 * The children are wrapped in `display: contents` so they stay direct
 * participants in the grid; hiding the wrapper hides them without introducing a
 * layout box that would break the columns on a wide screen.
 *
 * `activeCount` is how many filters are set to something other than their
 * default, so the button can say so while it is collapsed.
 */
export function FilterBar({ search, activeCount = 0, columns = 'sm:grid-cols-3', children }) {
  const [isOpen, setOpen] = useState(false)
  const hasFilters = Boolean(children)

  return (
    <div className={`grid grid-cols-1 gap-3 ${columns}`}>
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">{search}</div>
        {hasFilters ? (
          <Button
            aria-expanded={isOpen}
            className="shrink-0 sm:hidden"
            size="sm"
            variant={activeCount > 0 ? 'primary' : 'outline'}
            onPress={() => setOpen((open) => !open)}
          >
            <IconFilter height={16} width={16} />
            {activeCount > 0 ? `Filters (${activeCount})` : 'Filters'}
          </Button>
        ) : null}
      </div>

      {hasFilters ? (
        <div className={`${isOpen ? 'contents' : 'hidden'} sm:contents`}>{children}</div>
      ) : null}
    </div>
  )
}
