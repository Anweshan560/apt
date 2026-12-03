import { AlertDialog, Button } from '@heroui/react'

import { IconTrash } from './Icons'

/** Written out per tone so Tailwind can see every class it must ship. */
const TONES = {
  danger: 'border-danger/25 bg-danger-soft text-danger',
  accent: 'border-accent/25 bg-accent-soft text-accent',
  success: 'border-success/25 bg-success-soft text-success-soft-foreground',
  warning: 'border-warning/25 bg-warning-soft text-warning-soft-foreground',
}

/**
 * Confirmation step before an action that is hard to take back. Defaults to the
 * destructive look; pass a `tone` and `icon` for a step that merely advances a
 * workflow, such as confirming a move-out.
 */
export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  body,
  confirmLabel = 'Delete',
  isBusy = false,
  onConfirm,
  tone = 'danger',
  icon,
  busyLabel,
}) {
  return (
    <AlertDialog.Backdrop isOpen={isOpen} variant="blur" onOpenChange={onOpenChange}>
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <div className="flex items-start gap-3">
              <span
                className={`grid size-10 shrink-0 place-items-center rounded-2xl border ${
                  TONES[tone] ?? TONES.danger
                }`}
              >
                {icon ?? <IconTrash height={18} width={18} />}
              </span>
              <AlertDialog.Heading className="pt-1.5 text-base font-semibold tracking-tight">
                {title}
              </AlertDialog.Heading>
            </div>
          </AlertDialog.Header>

          <AlertDialog.Body>
            <div className="text-sm text-muted">{body}</div>
          </AlertDialog.Body>

          <AlertDialog.Footer className="-mx-6 -mb-6 mt-5 border-t border-border/70 bg-surface-secondary/50 px-6 py-4">
            <Button isDisabled={isBusy} variant="ghost" onPress={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              isDisabled={isBusy}
              variant={tone === 'danger' ? 'danger' : 'primary'}
              onPress={onConfirm}
            >
              {isBusy ? (busyLabel ?? 'Working…') : confirmLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  )
}
