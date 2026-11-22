import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { X, GripVertical } from 'lucide-react'
import { CATEGORY_ICONS } from './ItemRow'

const BLUE = '#0050AA'

// Kategorie-Reihenfolge per Ziehen am Griff ändern. Pointer-Ereignisse statt
// HTML5-Drag-and-Drop, damit es auch mit dem Finger geht (Touchscreens kennen
// kein HTML5-Drag-and-Drop). Gleiches Verfahren wie im Orte-Dialog.
export default function CategoryOrderDialog({ order, onClose, onSave }) {
  const { t } = useTranslation()
  const [items, setItems] = useState(order)
  const [dragIndex, setDragIndex] = useState(null)
  const drag = useRef(null) // { pointerId, startY, index, rowH }
  const itemsRef = useRef(items)
  itemsRef.current = items

  function onGripDown(e, i) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const row = e.currentTarget.closest('[data-cat-row]')
    drag.current = { pointerId: e.pointerId, startY: e.clientY, index: i, rowH: row?.offsetHeight || 44 }
    setDragIndex(i)
  }

  function onGripMove(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    // ab einer halben Zeile den Platz tauschen
    const steps = Math.round((e.clientY - d.startY) / d.rowH)
    if (steps === 0) return
    const from = d.index
    const to = Math.max(0, Math.min(itemsRef.current.length - 1, from + steps))
    if (to === from) return
    const next = [...itemsRef.current]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    itemsRef.current = next
    setItems(next)
    d.startY += (to - from) * d.rowH
    d.index = to
    setDragIndex(to)
  }

  function onGripUp(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    setDragIndex(null)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <button onClick={onClose} className="text-gray-500"><X size={20} /></button>
          <span className="flex-1 font-semibold text-gray-800">{t('items.category_order_title')}</span>
          <button
            onClick={() => onSave(items)}
            className="px-4 py-1.5 rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: BLUE }}
          >
            {t('common.save')}
          </button>
        </div>
        <p className="px-5 pt-3 text-xs text-gray-400">{t('items.category_order_hint')}</p>
        <div className="px-3 py-2 overflow-y-auto">
          {items.map((key, i) => (
            <div
              key={key}
              data-cat-row
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border select-none ${dragIndex === i ? 'border-blue-300 bg-blue-50' : 'border-transparent hover:bg-gray-50'}`}
            >
              <span
                role="button"
                aria-label={t('inventory.drag_handle')}
                onPointerDown={(e) => onGripDown(e, i)}
                onPointerMove={onGripMove}
                onPointerUp={onGripUp}
                onPointerCancel={onGripUp}
                className="p-1.5 -m-1.5 shrink-0 cursor-grab active:cursor-grabbing text-gray-400"
                style={{ touchAction: 'none' }}
              >
                <GripVertical size={18} />
              </span>
              <span className="text-lg">{CATEGORY_ICONS[key] ?? '📦'}</span>
              <span className="text-sm text-gray-800">{t('items.cat_' + key)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
