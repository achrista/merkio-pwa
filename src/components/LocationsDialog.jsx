import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { X, GripVertical, Pencil, Trash2, Check } from 'lucide-react'
import api from '../api/client'
import ConfirmDialog from './ConfirmDialog'

const BLUE = '#0050AA'

/** Orte einer Vorratsliste: anlegen, umbenennen, löschen, Reihenfolge per Ziehen. */
export default function LocationsDialog({ listId, locations, items, onClose }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [order, setOrder] = useState(locations)
  const [dragIndex, setDragIndex] = useState(null)
  const [newName, setNewName] = useState('')
  const [editId, setEditId] = useState(null)
  const [editName, setEditName] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [error, setError] = useState('')
  const drag = useRef(null) // { pointerId, startY, index, rowH, startIds }
  const orderRef = useRef(order)
  orderRef.current = order

  // Änderungen anderer Geräte (SSE) übernehmen, solange nicht gerade gezogen wird
  useEffect(() => { if (dragIndex === null) setOrder(locations) }, [locations, dragIndex])

  const setCache = (locs) => queryClient.setQueryData(['locations', listId], { locations: locs })
  const failMsg = (err) => (err.response?.status === 409 ? t('inventory.location_exists') : t('inventory.location_failed'))

  async function add() {
    const name = newName.trim()
    if (!name) return
    try {
      const r = await api.post(`/lists/${listId}/locations`, { name })
      setCache([...order, r.data.location])
      setNewName('')
      setError('')
    } catch (err) { setError(failMsg(err)) }
  }

  async function rename(id) {
    const name = editName.trim()
    if (!name) { setEditId(null); return }
    try {
      const r = await api.patch(`/locations/${id}`, { name })
      setCache(order.map((l) => (l.id === id ? r.data.location : l)))
      setEditId(null)
      setError('')
    } catch (err) { setError(failMsg(err)) }
  }

  async function remove(loc) {
    setConfirm(null)
    try {
      await api.delete(`/locations/${loc.id}`)
      setCache(order.filter((l) => l.id !== loc.id))
      queryClient.invalidateQueries({ queryKey: ['items', listId] })
    } catch (err) { setError(failMsg(err)) }
  }

  // Ziehen per Pointer-Ereignissen am Griff: funktioniert mit Maus UND Finger.
  // (HTML5-Drag-and-Drop gibt es auf Touchscreens nicht.)
  function onGripDown(e, i) {
    if (editId !== null) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const row = e.currentTarget.closest('[data-loc-row]')
    drag.current = { pointerId: e.pointerId, startY: e.clientY, index: i, rowH: row?.offsetHeight || 44, startIds: order.map((l) => l.id) }
    setDragIndex(i)
  }

  function onGripMove(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    // ab einer halben Zeile den Platz tauschen
    const steps = Math.round((e.clientY - d.startY) / d.rowH)
    if (steps === 0) return
    const from = d.index
    const to = Math.max(0, Math.min(orderRef.current.length - 1, from + steps))
    if (to === from) return
    const next = [...orderRef.current]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    orderRef.current = next
    setOrder(next)
    d.startY += (to - from) * d.rowH
    d.index = to
    setDragIndex(to)
  }

  async function onGripUp(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    const ids = orderRef.current.map((l) => l.id)
    // Sofort in den Cache, sonst springt die Liste bis zur Server-Antwort zurück
    setCache(orderRef.current)
    setDragIndex(null)
    if (ids.join() === d.startIds.join()) return
    try {
      const r = await api.put(`/lists/${listId}/locations/order`, { ids })
      setCache(r.data.locations)
    } catch (err) {
      setError(failMsg(err))
      queryClient.invalidateQueries({ queryKey: ['locations', listId] })
    }
  }

  const countFor = (id) => items.filter((i) => i.locationId === id).length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <span className="flex-1 font-semibold text-gray-800">{t('inventory.manage_locations')}</span>
          <button onClick={onClose} className="text-gray-500"><X size={20} /></button>
        </div>
        <div className="px-5 pt-3 flex gap-2">
          <input
            type="text"
            value={newName}
            maxLength={100}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder={t('inventory.location_placeholder')}
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          />
          <button onClick={add} disabled={!newName.trim()} className="px-3 rounded-lg text-sm font-semibold text-white disabled:opacity-40" style={{ backgroundColor: BLUE }}>
            {t('common.add')}
          </button>
        </div>
        {error && <p className="px-5 pt-2 text-xs text-red-600">{error}</p>}
        {order.length > 1 && <p className="px-5 pt-3 text-xs text-gray-400">{t('inventory.locations_hint')}</p>}
        <div className="px-3 py-2 overflow-y-auto">
          {order.length === 0 && <p className="px-2 py-4 text-sm text-gray-400 text-center">{t('inventory.no_locations')}</p>}
          {order.map((loc, i) => (
            <div
              key={loc.id}
              data-loc-row
              className={`flex items-center gap-2 px-2 py-2 rounded-lg border select-none ${dragIndex === i ? 'border-blue-300 bg-blue-50' : 'border-transparent hover:bg-gray-50'}`}
            >
              <span
                role="button"
                aria-label={t('inventory.drag_handle')}
                onPointerDown={(e) => onGripDown(e, i)}
                onPointerMove={onGripMove}
                onPointerUp={onGripUp}
                onPointerCancel={onGripUp}
                className="p-1.5 -m-1 shrink-0 cursor-grab active:cursor-grabbing text-gray-400"
                style={{ touchAction: 'none' }}
              >
                <GripVertical size={18} />
              </span>
              {editId === loc.id ? (
                <>
                  <input
                    autoFocus
                    value={editName}
                    maxLength={100}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') rename(loc.id); if (e.key === 'Escape') setEditId(null) }}
                    className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm"
                  />
                  <button onClick={() => rename(loc.id)} aria-label={t('common.save')} className="text-blue-700 p-1"><Check size={16} /></button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm text-gray-800 truncate">{loc.name}</span>
                  <span className="text-xs text-gray-400">{countFor(loc.id)}</span>
                  <button onClick={() => { setEditId(loc.id); setEditName(loc.name) }} aria-label={t('inventory.rename')} className="text-gray-500 p-1"><Pencil size={15} /></button>
                  <button onClick={() => setConfirm(loc)} aria-label={t('common.delete')} className="text-red-500 p-1"><Trash2 size={15} /></button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {confirm && (
        <ConfirmDialog
          title={t('inventory.delete_location_title', { name: confirm.name })}
          message={countFor(confirm.id) > 0 ? t('inventory.delete_location_message', { count: countFor(confirm.id) }) : null}
          confirmLabel={t('common.delete')}
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={() => remove(confirm)}
        />
      )}
    </div>
  )
}
