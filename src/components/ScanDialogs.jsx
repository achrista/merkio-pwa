import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import api from '../api/client'
import { CATEGORY_ICONS } from './ItemRow'
import { SHOPPING_CATEGORIES } from '../utils/categories'

const BLUE = '#0050AA'
const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500'

/** Unbekannter Code: Namen (mit Vorschlägen) und Kategorie eingeben. onDone(null) = überspringen. */
export function ScanNameDialog({ code, onDone }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [iconKey, setIconKey] = useState('other')
  const [suggestions, setSuggestions] = useState([])

  useEffect(() => {
    const q = name.trim()
    if (q.length < 2) { setSuggestions([]); return }
    let active = true
    const timer = setTimeout(async () => {
      try {
        const r = await api.get('/suggestions', { params: { q } })
        if (active) setSuggestions((r.data.suggestions ?? []).slice(0, 5))
      } catch { if (active) setSuggestions([]) }
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [name])

  const submit = () => name.trim() && onDone({ name: name.trim(), iconKey })

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl space-y-3">
        <h3 className="font-semibold text-gray-800">{t('scan.unknown_title')}</h3>
        <p className="text-xs text-gray-500">{t('scan.unknown_hint', { code })}</p>
        <input autoFocus value={name} maxLength={255} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder={t('common.name')} className={inputCls} />
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button key={s} onClick={() => setName(s)} className="text-xs px-2.5 py-1 rounded-full border border-gray-300 text-gray-700">{s}</button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {SHOPPING_CATEGORIES.map((k) => (
            <button key={k} onClick={() => setIconKey(k)} title={t('items.cat_' + k)}
              className="text-lg w-9 h-9 rounded-lg border flex items-center justify-center"
              style={iconKey === k ? { borderColor: BLUE, backgroundColor: 'var(--pill-bg)' } : { borderColor: 'transparent' }}>
              {CATEGORY_ICONS[k]}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={() => onDone(null)} className="px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-gray-100">{t('scan.skip')}</button>
          <button onClick={submit} disabled={!name.trim()} className="px-4 py-1.5 text-sm font-semibold text-white rounded-lg disabled:opacity-40" style={{ backgroundColor: BLUE }}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Nach dem Einräumen: Ort und MHD gleich mit erfassen. onDone(null) = überspringen. */
export function ScanDetailsDialog({ item, locations, onDone }) {
  const { t } = useTranslation()
  const [locationId, setLocationId] = useState(item.locationId ?? '')
  const [dueDate, setDueDate] = useState(item.dueDate ? String(item.dueDate).slice(0, 10) : '')

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl space-y-3">
        <h3 className="font-semibold text-gray-800">{item.name}</h3>
        <label className="block">
          <span className="text-xs text-gray-500">{t('inventory.location')}</span>
          <select value={locationId} onChange={(e) => setLocationId(e.target.value === '' ? '' : Number(e.target.value))} className={inputCls + ' bg-white'}>
            <option value="">{t('inventory.no_location')}</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-gray-500">{t('inventory.best_before')}</span>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={() => onDone(null)} className="px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-gray-100">{t('scan.skip')}</button>
          <button onClick={() => onDone({ locationId: locationId === '' ? null : locationId, dueDate: dueDate || null })}
            className="px-4 py-1.5 text-sm font-semibold text-white rounded-lg" style={{ backgroundColor: BLUE }}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
