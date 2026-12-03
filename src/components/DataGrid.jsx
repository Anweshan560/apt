import { EmptyNotice } from './EmptyNotice'

/**
 * Card layout for a list of rows. `renderCard(row)` returns the body of one
 * card.
 *
 * Everything is on the page at once — no page numbers, no "next" button. People
 * scroll, which is what they already do everywhere else, and Ctrl-F finds a row
 * that page two would have hidden.
 */
export function DataGrid({
  rows,
  renderCard,
  columns = 'sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4',
  emptyIcon,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  emptyAction,
}) {
  if (rows.length === 0) {
    return (
      <EmptyNotice
        action={emptyAction}
        description={emptyDescription}
        icon={emptyIcon}
        title={emptyTitle}
      />
    )
  }

  return (
    <div className={`grid grid-cols-1 gap-3.5 ${columns}`}>
      {rows.map((row) => (
        <div key={row.id}>{renderCard(row)}</div>
      ))}
    </div>
  )
}
