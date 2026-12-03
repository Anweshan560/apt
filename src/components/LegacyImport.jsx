import { Button, Card, toast } from '@heroui/react'
import { useEffect, useState } from 'react'

import { IconUpload } from './Icons'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { clearLegacyData, readLegacyData } from '../lib/api'

/**
 * A one-time offer to move data across.
 *
 * Before there was a server, everything lived in this browser. Somebody
 * upgrading has a building's worth of rooms and payments sitting in
 * `localStorage` that the server has never seen, and nobody should have to
 * retype it.
 *
 * It appears once, only for an owner, only when there is something to move, and
 * the browser copy is downloaded as a backup before it is cleared — so a failed
 * import cannot be the moment the data was lost.
 */
export function LegacyImport() {
  const { canManageData } = useAuth()
  const { actions, rooms } = useData()
  const [found, setFound] = useState(null)
  const [isBusy, setBusy] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (!canManageData) return
    setFound(readLegacyData())
  }, [canManageData])

  if (!canManageData || !found || dismissed) return null

  const saveCopy = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ app: 'estate', version: 1, data: found.data }, null, 2)], {
        type: 'application/json',
      }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `estate-browser-data-${new Date().toISOString().slice(0, 10)}.json`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const move = async () => {
    setBusy(true)
    try {
      // Keep a copy on disk first: this is the only moment the data exists in
      // one place only.
      saveCopy()
      const result = await actions.importFromBrowser(found.data)
      clearLegacyData()
      setFound(null)
      const moved = Object.entries(result?.counts ?? {})
        .filter(([, n]) => n > 0)
        .map(([name, n]) => `${n} ${name}`)
        .join(', ')
      toast.success(`Moved to the server: ${moved || 'nothing new'}.`)
    } catch (error) {
      toast.danger(`${error.message} Your browser copy has not been touched.`)
    } finally {
      setBusy(false)
    }
  }

  const summary = Object.entries(found.counts)
    .filter(([, n]) => n > 0)
    .map(([name, n]) => `${n} ${name}`)
    .join(' · ')

  return (
    <Card className="panel-card flex flex-col gap-3 border-accent/30 p-4">
      <div className="flex items-start gap-3">
        <span className="tone-tile tone-accent grid size-10 shrink-0 place-items-center rounded-lg">
          <IconUpload height={18} width={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Data saved in this browser</p>
          <p className="mt-0.5 text-sm text-muted">
            From before this app had a server. {summary}.
          </p>
          <p className="mt-1 text-xs text-muted">
            {rooms.length > 0
              ? 'The server already has data — anything with the same id is left alone, so nothing here can overwrite it.'
              : 'Moving it across puts everything on the server, where everyone can see it.'}{' '}
            A copy is downloaded first, either way.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button isDisabled={isBusy} size="sm" onPress={move}>
          {isBusy ? 'Moving…' : 'Move it to the server'}
        </Button>
        <Button isDisabled={isBusy} size="sm" variant="outline" onPress={saveCopy}>
          Just download a copy
        </Button>
        <Button isDisabled={isBusy} size="sm" variant="ghost" onPress={() => setDismissed(true)}>
          Not now
        </Button>
      </div>
    </Card>
  )
}
