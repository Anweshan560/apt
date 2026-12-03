import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ErrorBoundary } from './ErrorBoundary'

function Boom({ shouldThrow }) {
  if (shouldThrow) throw new Error('Something specific broke')
  return <p>The page rendered</p>
}

beforeEach(() => {
  // React logs the caught error itself; keep the test output readable.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('ErrorBoundary', () => {
  it('renders its children when nothing goes wrong', () => {
    render(
      <ErrorBoundary>
        <Boom shouldThrow={false} />
      </ErrorBoundary>,
    )
    expect(screen.getByText('The page rendered')).toBeTruthy()
  })

  it('shows a way out instead of a blank window', () => {
    render(
      <ErrorBoundary>
        <Boom shouldThrow />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: /something went wrong/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy()
  })

  it('names the error, so a bug report can say what happened', () => {
    render(
      <ErrorBoundary>
        <Boom shouldThrow />
      </ErrorBoundary>,
    )
    expect(screen.getByText(/Something specific broke/)).toBeTruthy()
  })

  it('reassures that nothing was lost — the thing people actually fear', () => {
    render(
      <ErrorBoundary>
        <Boom shouldThrow />
      </ErrorBoundary>,
    )
    expect(screen.getByText(/nothing you saved has been lost/i)).toBeTruthy()
  })

  it('recovers when the cause is gone', async () => {
    const user = userEvent.setup()

    /*
     * The condition has to live outside the element tree. "Try again" clears
     * the boundary's own state and re-renders the *same* child element, so a
     * `shouldThrow` prop would still hold the value it was given before the
     * crash and the component would simply throw again.
     */
    let broken = true
    function Flaky() {
      if (broken) throw new Error('Still broken')
      return <p>The page rendered</p>
    }

    render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: /something went wrong/i })).toBeTruthy()

    broken = false
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(screen.getByText('The page rendered')).toBeTruthy()
  })
})
