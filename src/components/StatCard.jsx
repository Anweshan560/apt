const TONES = {
  accent: 'tone-accent',
  success: 'tone-success',
  warning: 'tone-warning',
  danger: 'tone-danger',
  default: 'tone-default',
}

/**
 * Headline number on a tonal card, with a matching icon tile and an optional
 * bar for values that are a share of something.
 */
export function StatCard({ label, value, hint, icon, tone = 'default', progress }) {
  return (
    <div className={`tone-card group rounded-xl py-4 pl-[1.125rem] pr-4 ${TONES[tone] ?? TONES.default}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</p>
          {/*
            A formatted amount can be far longer than a count, and the card is
            only ~200px wide in a three-up row. The size steps down with the
            viewport and the text is allowed to wrap rather than overflow.
          */}
          <p className="mt-1.5 break-words text-2xl font-semibold leading-none tabular-nums sm:text-3xl">
            {value}
          </p>
        </div>
        {icon ? (
          <span className="tone-tile grid size-10 shrink-0 place-items-center rounded-lg">
            {icon}
          </span>
        ) : null}
      </div>

      {typeof progress === 'number' ? (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-[var(--card-line)]">
          <div
            className="h-full rounded-full bg-[var(--tone)] transition-[width] duration-500"
            style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }}
          />
        </div>
      ) : null}

      {hint ? <p className="mt-2 text-xs text-muted">{hint}</p> : null}
    </div>
  )
}
