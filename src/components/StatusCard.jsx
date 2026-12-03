/**
 * A neutral record card that carries its status as a thin coloured rail down
 * the leading edge. The look comes from `.tone-card` in `index.css`; this
 * component picks which `--tone` applies, and whether the card behaves as a
 * button — only then does it hover like one.
 *
 * Pass `onOpen` to make the card itself activate — it then behaves as a button
 * for keyboard and screen-reader users. Controls inside the card must stop
 * propagation so pressing edit does not also open the card; `<CardControls>`
 * does that for you.
 */
const TONES = {
  success: 'tone-success',
  danger: 'tone-danger',
  warning: 'tone-warning',
  accent: 'tone-accent',
  default: 'tone-default',
}

/** Wrap anything interactive inside a clickable card in this. */
export function CardControls({ className = '', children }) {
  return (
    <div
      className={className}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  )
}

export function StatusCard({ tone = 'default', className = '', title, onOpen, openLabel, children }) {
  const interactive = typeof onOpen === 'function'

  return (
    <div
      aria-label={interactive ? openLabel : undefined}
      className={[
        'tone-card flex h-full flex-col gap-2.5 rounded-xl py-3.5 pl-[1.125rem] pr-3.5',
        'focus-within:ring-2 focus-within:ring-focus',
        interactive ? 'tone-card--action focus-visible:ring-2 focus-visible:ring-focus' : '',
        TONES[tone] ?? TONES.default,
        className,
      ].join(' ')}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      title={[title, interactive ? openLabel : null].filter(Boolean).join(' — ') || undefined}
      onClick={interactive ? onOpen : undefined}
      onKeyDown={
        interactive
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onOpen()
              }
            }
          : undefined
      }
    >
      {children}
    </div>
  )
}
