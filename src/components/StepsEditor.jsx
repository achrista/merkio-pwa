import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X, GripVertical } from 'lucide-react'
import { newStepId } from '../utils/todoFormat'

const BLUE = '#0050AA'

// Schritte einer Aufgabe im Detail-Dialog: abhaken, umbenennen, löschen, am Griff
// verschieben (Pointer-Ereignisse wie im Kategorie-Dialog, geht auch mit dem Finger),
// neue per Enter - danach bleibt das Feld für den nächsten Schritt offen.
export default function StepsEditor({ steps, onChange }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const [dragIndex, setDragIndex] = useState(null)
  const drag = useRef(null)
  const stepsRef = useRef(steps)
  stepsRef.current = steps

  function add() {
    const text = draft.trim()
    if (!text) return
    onChange([...steps, { id: newStepId(), text: text.slice(0, 500), done: false }])
    setDraft('')
  }

  const update = (id, patch) => onChange(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  const remove = (id) => onChange(steps.filter((s) => s.id !== id))

  function onGripDown(e, i) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const row = e.currentTarget.closest('[data-step-row]')
    drag.current = { pointerId: e.pointerId, startY: e.clientY, index: i, rowH: row?.offsetHeight || 36 }
    setDragIndex(i)
  }
  function onGripMove(e) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const delta = Math.round((e.clientY - d.startY) / d.rowH)
    if (!delta) return
    const to = Math.max(0, Math.min(stepsRef.current.length - 1, d.index + delta))
    if (to === d.index) return
    const next = [...stepsRef.current]
    const [moved] = next.splice(d.index, 1)
    next.splice(to, 0, moved)
    stepsRef.current = next
    onChange(next)
    d.startY += (to - d.index) * d.rowH
    d.index = to
    setDragIndex(to)
  }
  function onGripUp(e) {
    if (drag.current?.pointerId !== e.pointerId) return
    drag.current = null
    setDragIndex(null)
  }

  return (
    <div>
      <div className="text-xs text-gray-500 mb-1">{t('todo.steps_label')}</div>
      <div className="space-y-0.5">
        {steps.map((s, i) => (
          <div key={s.id} data-step-row className={`flex items-center gap-2 rounded-lg px-1 ${dragIndex === i ? 'bg-blue-50' : ''}`}>
            <span
              role="button"
              aria-label={t('inventory.drag_handle')}
              onPointerDown={(e) => onGripDown(e, i)}
              onPointerMove={onGripMove}
              onPointerUp={onGripUp}
              onPointerCancel={onGripUp}
              className="p-1 shrink-0 cursor-grab text-gray-300"
              style={{ touchAction: 'none' }}
            >
              <GripVertical size={14} />
            </span>
            <button
              onClick={() => update(s.id, { done: !s.done })}
              aria-label="toggle"
              className="w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center"
              style={s.done ? { backgroundColor: BLUE, borderColor: BLUE } : { borderColor: 'var(--pill-border)' }}
            />
            <input
              value={s.text}
              onChange={(e) => update(s.id, { text: e.target.value.slice(0, 500) })}
              onBlur={(e) => { if (!e.target.value.trim()) remove(s.id) }}
              className={`flex-1 min-w-0 text-sm py-1.5 bg-transparent focus:outline-none ${s.done ? 'line-through text-gray-400' : 'text-gray-800'}`}
            />
            <button onClick={() => remove(s.id)} className="text-gray-300 hover:text-red-500 p-1" aria-label={t('common.delete')}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
        onBlur={add}
        placeholder={t('todo.step_add')}
        className="w-full mt-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
      />
    </div>
  )
}
