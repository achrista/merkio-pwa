import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { X, Trash2 } from 'lucide-react'
import api from '../api/client'
import { CATEGORY_ICONS } from './ItemRow'
import { SHOPPING_CATEGORIES } from '../utils/categories'

const BLUE = '#0050AA'
const NEW_LOCATION = '__new__'
const inputCls = 'w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500'

/** Artikel im Vorrat bearbeiten: Name, Bestand, Ort, MHD, Mindestbestand, Kategorie, Notiz. */
export default function InventoryItemModal({ item, listId, locations, onClose, onSave, onDelete }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState(item.name ?? '')
  const [quantity, setQuantity] = useState(item.quantity ?? '')
  const [unit, setUnit] = useState(item.unit ?? '')
  const [locationId, setLocationId] = useState(item.locationId ?? '')
  const [newLocation, setNewLocation] = useState(null) // null = kein Eingabefeld
  const [locError, setLocError] = useState('')
  const [dueDate, setDueDate] = useState(item.dueDate ? String(item.dueDate).slice(0, 10) : '')
  const [minQuantity, setMinQuantity] = useState(item.minQuantity ?? '')
  const [iconKey, setIconKey] = useState(item.iconKey ?? 'other')
  const [content, setContent] = useState(item.content ?? '')

  function onLocationChange(value) {
    if (value === NEW_LOCATION) { setNewLocation(''); return }
    setLocationId(value === '' ? '' : Number(value))
  }

  async function createLocation() {
    const n = newLocation.trim()
    if (!n) { setNewLocation(null); return }
    try {
      const r = await api.post(`/lists/${listId}/locations`, { name: n })
      const loc = r.data.location
      queryClient.setQueryData(['locations', listId], (old) => ({ locations: [...(old?.locations ?? []), loc] }))
      setLocationId(loc.id)
      setNewLocation(null)
      setLocError('')
    } catch (err) {
      setLocError(err.response?.status === 409 ? t('inventory.location_exists') : t('inventory.location_failed'))
    }
  }

  function handleSave() {
    if (!name.trim()) return
    onSave({
      name: name.trim(),
      quantity: quantity.trim() || null,
      unit: unit.trim() || null,
      locationId: locationId === '' ? null : locationId,
      dueDate: dueDate || null,
      minQuantity: String(minQuantity).trim() || null,
      iconKey,
      category: iconKey,
      content: content.trim() || null,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <button onClick={onClose} className="text-gray-500"><X size={20} /></button>
          <span className="flex-1 font-semibold text-gray-800 truncate">{item.name}</span>
          <button onClick={onDelete} aria-label={t('common.delete')} className="text-red-500 p-1 hover:bg-red-50 rounded"><Trash2 size={18} /></button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          <input autoFocus type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('common.name')} className={inputCls} />

          <div className="flex gap-2">
            <label className="flex-1">
              <span className="text-xs text-gray-500">{t('inventory.stock')}</span>
              <input type="text" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputCls} />
            </label>
            <label className="flex-1">
              <span className="text-xs text-gray-500">{t('inventory.unit')}</span>
              <input type="text" value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} placeholder={t('inventory.unit_placeholder')} className={inputCls} />
            </label>
          </div>

          <label className="block">
            <span className="text-xs text-gray-500">{t('inventory.location')}</span>
            {newLocation === null ? (
              <select value={locationId} onChange={(e) => onLocationChange(e.target.value)} className={inputCls + ' bg-white'}>
                <option value="">{t('inventory.no_location')}</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                <option value={NEW_LOCATION}>{t('inventory.new_location')}</option>
              </select>
            ) : (
              <div className="flex gap-2">
                <input
                  autoFocus
                  type="text"
                  value={newLocation}
                  maxLength={100}
                  onChange={(e) => setNewLocation(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); createLocation() } if (e.key === 'Escape') setNewLocation(null) }}
                  placeholder={t('inventory.location_placeholder')}
                  className={inputCls}
                />
                <button onClick={createLocation} className="px-3 rounded-lg text-sm font-semibold text-white" style={{ backgroundColor: BLUE }}>{t('common.add')}</button>
              </div>
            )}
            {locError && <span className="text-xs text-red-600">{locError}</span>}
          </label>

          <div className="flex gap-2">
            <label className="flex-1">
              <span className="text-xs text-gray-500">{t('inventory.best_before')}</span>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
            </label>
            <label className="flex-1">
              <span className="text-xs text-gray-500">{t('inventory.min_stock')}</span>
              <input type="text" inputMode="decimal" value={minQuantity} onChange={(e) => setMinQuantity(e.target.value)} className={inputCls} />
            </label>
          </div>

          <div>
            <div className="text-xs text-gray-500 mb-1.5">{t('items.category_icon')}</div>
            <div className="flex flex-wrap gap-1.5">
              {SHOPPING_CATEGORIES.map((k) => (
                <button
                  key={k}
                  onClick={() => setIconKey(k)}
                  title={t('items.cat_' + k)}
                  className="text-lg w-9 h-9 rounded-lg border flex items-center justify-center"
                  style={iconKey === k ? { borderColor: BLUE, backgroundColor: 'var(--pill-bg)' } : { borderColor: 'transparent' }}
                >
                  {CATEGORY_ICONS[k]}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-xs text-gray-500">{t('inventory.notes')}</span>
            <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={2} className={inputCls + ' resize-y'} />
          </label>
        </div>

        <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-gray-100">{t('common.cancel')}</button>
          <button onClick={handleSave} disabled={!name.trim()} className="px-4 py-1.5 text-sm font-semibold text-white rounded-lg disabled:opacity-40" style={{ backgroundColor: BLUE }}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
