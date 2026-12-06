import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import api from '../api/client'
import { signInMicrosoft, fetchMsTodo, mapLists, trimImport } from '../utils/msTodo'

const BLUE = '#0050AA'

// Import aus Microsoft To Do: anmelden -> Listen lesen -> auswählen -> übernehmen.
// Der Microsoft-Token bleibt in diesem Fenster; ans Backend gehen nur die Aufgaben.
export default function MsImportDialog({ groups, onClose }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [step, setStep] = useState('intro') // intro | loading | select | importing | done | error
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [msLists, setMsLists] = useState([])
  const [selected, setSelected] = useState(new Set())
  const [includeCompleted, setIncludeCompleted] = useState(false)
  const [chosenGroup, setGroupId] = useState(null)
  // Gruppen können beim Öffnen per Link noch laden: dann die erste nehmen
  const groupId = chosenGroup ?? groups[0]?.id ?? null
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone

  async function start() {
    setError('')
    try {
      const token = await signInMicrosoft()
      setStep('loading')
      const data = await fetchMsTodo(token, (done, total) => setProgress({ done, total }))
      setMsLists(data)
      setSelected(new Set(data.map((_, i) => i).filter((i) => data[i].tasks.length > 0)))
      setStep('select')
    } catch (err) {
      if (err.message === 'cancelled') { setStep('intro'); return }
      console.error('ms import failed', err)
      setError(err.message === 'popup_blocked' ? t('msimport.error_popup') : t('msimport.error'))
      setStep('error')
    }
  }

  const preview = useMemo(() => {
    const chosen = msLists.filter((_, i) => selected.has(i))
    return trimImport(mapLists(chosen, { tz, includeCompleted }))
  }, [msLists, selected, includeCompleted, tz])

  const itemCount = preview.lists.reduce((n, l) => n + l.items.length, 0)

  async function runImport() {
    if (!groupId || preview.lists.length === 0) return
    setStep('importing')
    try {
      const res = await api.post(`/groups/${groupId}/import/todo`, { lists: preview.lists })
      setResult(res.data)
      queryClient.invalidateQueries({ queryKey: ['groups'] })
      queryClient.invalidateQueries({ queryKey: ['lists'] })
      queryClient.invalidateQueries({ queryKey: ['due'] })
      setStep('done')
    } catch (err) {
      console.error('ms import post failed', err)
      setError(t('msimport.error'))
      setStep('error')
    }
  }

  function toggle(i) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  const openCount = (l) => l.tasks.filter((x) => x.status !== 'completed').length
  const primaryBtn = 'w-full py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <span className="flex-1 font-semibold text-gray-800">{t('msimport.title')}</span>
          <button onClick={onClose} className="text-gray-500" disabled={step === 'importing'}><X size={20} /></button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-3 text-sm text-gray-700">
          {step === 'intro' && (
            <>
              <p>{t('msimport.intro')}</p>
              <button onClick={start} className={primaryBtn} style={{ backgroundColor: BLUE }}>{t('msimport.start')}</button>
            </>
          )}

          {step === 'loading' && (
            <p className="text-gray-500">{t('msimport.loading', progress)}</p>
          )}

          {step === 'select' && (
            <>
              {groups.length > 1 && (
                <label className="flex items-center gap-2">
                  <span className="text-gray-500">{t('msimport.target_group')}</span>
                  <select
                    value={groupId ?? ''}
                    onChange={(e) => setGroupId(Number(e.target.value))}
                    className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-sm"
                  >
                    {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </label>
              )}
              <div className="border border-gray-100 rounded-lg divide-y divide-gray-100">
                {msLists.map((l, i) => (
                  <label key={i} className="flex items-center gap-3 px-3 py-2">
                    <input type="checkbox" checked={selected.has(i)} onChange={() => toggle(i)} />
                    <span className="flex-1 truncate">{l.name}</span>
                    <span className="text-xs text-gray-400">{t('msimport.list_count', { count: openCount(l) })}</span>
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={includeCompleted} onChange={(e) => setIncludeCompleted(e.target.checked)} />
                <span>{t('msimport.include_completed')}</span>
              </label>
              {(preview.skippedItems > 0 || preview.skippedLists > 0) && (
                <div className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 space-y-0.5">
                  <div>{t('msimport.skipped_hint')}</div>
                  {preview.skippedLists > 0 && <div>{t('msimport.skipped_lists', { count: preview.skippedLists })}</div>}
                  {preview.skippedItems > 0 && <div>{t('msimport.skipped_items', { count: preview.skippedItems })}</div>}
                </div>
              )}
              {preview.lists.length === 0 && <p className="text-xs text-gray-400">{t('msimport.nothing')}</p>}
              <button
                onClick={runImport}
                disabled={!groupId || preview.lists.length === 0}
                className={primaryBtn}
                style={{ backgroundColor: BLUE }}
              >
                {t('msimport.import')} ({itemCount})
              </button>
            </>
          )}

          {step === 'importing' && <p className="text-gray-500">{t('msimport.importing')}</p>}

          {step === 'done' && result && (
            <>
              <p>{t('msimport.done', {
                lists: result.lists.length,
                items: result.lists.reduce((n, l) => n + l.itemCount, 0),
              })}</p>
              {result.skippedItems > 0 && <p className="text-xs text-gray-500">{t('msimport.done_skipped', { count: result.skippedItems })}</p>}
              {result.droppedRecurrences > 0 && <p className="text-xs text-gray-500">{t('msimport.dropped_repeat', { count: result.droppedRecurrences })}</p>}
              {result.lists[0] && (
                <button
                  onClick={() => { onClose(); navigate(`/groups/${groupId}/lists/${result.lists[0].id}/items`) }}
                  className={primaryBtn}
                  style={{ backgroundColor: BLUE }}
                >
                  {t('msimport.open_first')}
                </button>
              )}
            </>
          )}

          {step === 'error' && (
            <>
              <p className="text-red-500">{error}</p>
              <button onClick={() => setStep('intro')} className="w-full py-2 rounded-lg text-sm border border-gray-200">{t('msimport.start')}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
