import { Button, toast } from '@heroui/react'
import { useRef, useState } from 'react'

import { ConfirmDialog } from './ConfirmDialog'
import { IconDownload, IconUpload } from './Icons'
import { useData } from '../context/DataContext'
import { formatDate } from '../lib/format'

/**
 * Download a backup, or restore one.
 *
 * Every floor, tenant and payment lives in this browser's `localStorage` and
 * nowhere else — clearing site data wipes the lot with no way back. These two
 * buttons are the only insurance against that, which is why they sit on the
 * front page rather than buried in a settings screen.
 */
export function BackupControls() {
  const { actions } = useData()
  const fileRef = useRef(null)
  const [pending, setPending] = useState(null)
  const [isRestoring, setRestoring] = useState(false)

  const download = async () => {
    try {
      const backup = await actions.exportData()
      const stamp = new Date().toISOString().slice(0, 10)
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = `estate-backup-${stamp}.json`
      document.body.append(link)
      link.click()
      link.remove()
      // Revoking immediately can cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      toast.success('Backup downloaded.')
    } catch (error) {
      toast.danger(error.message)
    }
  }

  /* The file is read and checked before anything is written. */
  const choose = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = '' // so picking the same file twice still fires
    if (!file) return

    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      /*
       * Only enough is checked here to describe the file in the dialog. The
       * server validates it properly before anything is written — a check in
       * the browser is a courtesy, never the gate.
       */
      if (parsed?.app !== 'estate') throw new Error('That file is not an Estate backup.')
      setPending({
        name: file.name,
        exportedAt: parsed.exportedAt ?? null,
        counts: Object.fromEntries(
          Object.entries(parsed.data ?? {}).map(([key, rows]) => [
            key,
            Array.isArray(rows) ? rows.length : 0,
          ]),
        ),
        backup: parsed,
      })
    } catch (error) {
      toast.danger(
        error instanceof SyntaxError ? 'That file is not readable JSON.' : error.message,
      )
    }
  }

  const restore = async () => {
    setRestoring(true)
    try {
      await actions.importData(pending.backup)
      toast.success('Everything was restored from the backup.')
      setPending(null)
    } catch (error) {
      toast.danger(error.message)
    } finally {
      setRestoring(false)
    }
  }

  const counts = pending
    ? Object.entries(pending.counts).filter(([, n]) => n > 0)
    : []

  return (
    <>
      <Button size="sm" variant="outline" onPress={download}>
        <IconDownload height={16} width={16} />
        Back up
      </Button>
      <Button size="sm" variant="outline" onPress={() => fileRef.current?.click()}>
        <IconUpload height={16} width={16} />
        Restore
      </Button>
      <input
        ref={fileRef}
        accept="application/json,.json"
        className="hidden"
        type="file"
        onChange={choose}
      />

      <ConfirmDialog
        body={
          pending ? (
            <>
              <p>
                Everything in the app now will be replaced by the contents of{' '}
                <span className="font-medium text-foreground">{pending.name}</span>
                {pending.exportedAt ? `, backed up on ${formatDate(pending.exportedAt)}` : ''}.
              </p>
              <p className="mt-2 tabular-nums">
                {counts.map(([name, n], index) => (
                  <span key={name}>
                    {index > 0 ? ' · ' : ''}
                    {n} {name}
                  </span>
                ))}
              </p>
              <p className="mt-2">
                Anything you have not backed up will be lost. Download a backup first if you are
                not sure.
              </p>
            </>
          ) : null
        }
        busyLabel="Restoring…"
        confirmLabel="Yes, restore it"
        isBusy={isRestoring}
        isOpen={pending !== null}
        title="Restore from this backup?"
        onConfirm={restore}
        onOpenChange={(open) => !open && setPending(null)}
      />
    </>
  )
}
