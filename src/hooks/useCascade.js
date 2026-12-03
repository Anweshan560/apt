import { useEffect, useState } from 'react'

import { useData } from '../context/DataContext'

/**
 * What deleting `row` would take with it.
 *
 * The counts used to be a synchronous read of local arrays. They live in the
 * database now, so the dialog asks for them when it opens and shows nothing
 * rather than a wrong number while the answer is on its way — a confirmation
 * that under-reports what it destroys is worse than one that waits a moment.
 */
export function useCascade(entity, row) {
  const { actions } = useData()
  const [cascade, setCascade] = useState(null)

  useEffect(() => {
    if (!row) {
      setCascade(null)
      return undefined
    }

    let cancelled = false
    setCascade(null)
    actions
      .describeCascade(entity, row.id)
      .then((result) => {
        if (!cancelled) setCascade(result)
      })
      .catch(() => {
        // Leaving it null keeps the dialog honest: it simply says nothing.
        if (!cancelled) setCascade(null)
      })

    return () => {
      cancelled = true
    }
  }, [actions, entity, row])

  return cascade
}
