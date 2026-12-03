import { EmptyState } from '@heroui/react'

/**
 * What a list says when it has nothing to show.
 *
 * There are two quite different reasons a list is empty, and saying the wrong
 * one is what makes an app feel broken: either nothing has been added yet — in
 * which case the answer is a way to add the first one — or a filter is hiding
 * what is there, in which case the answer is a way to clear it. Callers decide
 * which, and pass the matching action.
 *
 * The icon is what stops an empty page reading as a failed load: a page with a
 * shape on it looks finished, a page with one grey sentence looks broken.
 */
export function EmptyNotice({ icon, title, description, action, className = '' }) {
  return (
    <EmptyState className={`py-12 ${className}`}>
      <div className="flex flex-col items-center px-4 text-center">
        {icon ? (
          <span className="mb-3.5 grid size-12 place-items-center rounded-2xl border border-border/60 bg-surface-secondary text-muted">
            {icon}
          </span>
        ) : null}

        <p className="text-sm font-medium">{title}</p>

        {description ? (
          <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted">{description}</p>
        ) : null}

        {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
      </div>
    </EmptyState>
  )
}
