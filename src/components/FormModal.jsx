import { Button, Modal } from '@heroui/react'

/**
 * Groups related fields under a small heading, with a rule between sections.
 * `columns` is the grid the fields lay out on.
 */
export function FormSection({ title, description, columns = 'sm:grid-cols-2', children }) {
  return (
    <section className="border-t border-border/60 pt-5 first:border-t-0 first:pt-0">
      {title ? (
        <div className="mb-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            {title}
          </h3>
          {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
        </div>
      ) : null}
      <div className={`grid grid-cols-1 gap-4 ${columns}`}>{children}</div>
    </section>
  )
}

/**
 * Standard create/edit dialog: a titled header strip, a scrollable body of
 * sections, and a cancel / submit footer.
 *
 * Two layout notes, both because HeroUI puts the dialog's `p-6` on the dialog
 * itself rather than on each section:
 *   - header and footer use negative margins to bleed to the dialog's edges,
 *     so their tinted strips are not floating boxes with white gutters;
 *   - the body is widened by 12px and padded back by 12px, which parks the
 *     scrollbar in the gutter instead of on top of the fields.
 */
export function FormModal({
  isOpen,
  onOpenChange,
  title,
  description,
  icon,
  children,
  submitLabel = 'Save',
  onSubmit,
  isSubmitting = false,
  size = 'md',
  dialogClassName = '',
}) {
  return (
    <Modal.Backdrop isOpen={isOpen} variant="blur" onOpenChange={onOpenChange}>
      <Modal.Container size={size}>
        <Modal.Dialog className={dialogClassName}>
          <Modal.Header className="-mx-6 -mt-6 border-b border-border/70 bg-surface-secondary/50 px-6 pb-4 pt-6">
            <div className="flex items-start gap-3">
              {icon ? (
                <span className="brand-gradient grid size-10 shrink-0 place-items-center rounded-2xl text-white shadow-md">
                  {icon}
                </span>
              ) : null}
              <div className="min-w-0">
                <Modal.Heading className="text-base font-semibold tracking-tight">
                  {title}
                </Modal.Heading>
                {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
              </div>
            </div>
          </Modal.Header>

          <Modal.Body className="-mx-3 px-3 pt-1">
            <form
              className="flex flex-col gap-5"
              id="form-modal"
              onSubmit={(event) => {
                event.preventDefault()
                onSubmit()
              }}
            >
              {children}
            </form>
          </Modal.Body>

          <Modal.Footer className="-mx-6 -mb-6 border-t border-border/70 bg-surface-secondary/50 px-6 py-4">
            <Button isDisabled={isSubmitting} variant="ghost" onPress={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button isDisabled={isSubmitting} onPress={onSubmit}>
              {isSubmitting ? 'Saving…' : submitLabel}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
