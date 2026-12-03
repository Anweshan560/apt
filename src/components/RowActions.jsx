import { Button } from '@heroui/react'

import { IconEdit, IconTrash } from './Icons'

/** Edit / delete pair used at the end of every table row. */
export function RowActions({
  onEdit,
  onDelete,
  canEdit = true,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
  isDense = false,
}) {
  if (!canEdit) return <span className="text-xs text-muted">—</span>

  /*
   * Cards run tighter than table rows, so the hit areas shrink to match — but
   * only from `md` up. A 28px button is comfortable under a cursor and far too
   * small under a thumb, so on a phone these keep HeroUI's full 36px size.
   */
  const dense = isDense ? 'p-0 md:size-7 md:min-h-7' : ''
  const base = `row-action ${dense}`
  const icon = isDense ? 14 : 16

  return (
    <div className="row-actions flex shrink-0 justify-end gap-0.5">
      <Button
        aria-label={editLabel}
        className={base}
        isIconOnly
        size="sm"
        title={editLabel}
        variant="ghost"
        onPress={onEdit}
      >
        <IconEdit height={icon} width={icon} />
      </Button>
      <Button
        aria-label={deleteLabel}
        className={`row-action-danger text-danger ${base}`}
        isIconOnly
        size="sm"
        title={deleteLabel}
        variant="ghost"
        onPress={onDelete}
      >
        <IconTrash height={icon} width={icon} />
      </Button>
    </div>
  )
}
