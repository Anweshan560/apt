import { Component } from 'react'

/**
 * Catches a render error so one broken page does not take the whole app down.
 *
 * Without this, any throw during render unmounts everything and leaves a blank
 * white window with no way out but a manual reload — and on a tool holding
 * rent records, a blank window looks a lot like lost data.
 *
 * There is no error reporting service to send to, so the error is logged and
 * shown; "Try again" remounts the subtree, which is enough to recover from a
 * transient failure without losing the rest of the session.
 */
export class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Unhandled render error:', error, info?.componentStack)
  }

  retry = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="max-w-md">
          <h1 className="text-lg font-semibold tracking-tight">Something went wrong here</h1>
          <p className="mt-2 text-sm text-muted">
            The rest of the app is fine, and nothing you saved has been lost. Try this page again,
            or go back to the front page.
          </p>
          <p className="mt-3 break-words rounded-xl border border-border/60 bg-surface-secondary px-3 py-2 text-left font-mono text-xs text-muted">
            {String(error?.message ?? error)}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground"
            type="button"
            onClick={this.retry}
          >
            Try again
          </button>
          <a
            className="rounded-full border border-border px-4 py-2 text-sm font-medium"
            href="/"
          >
            Back to the front page
          </a>
        </div>
      </div>
    )
  }
}
