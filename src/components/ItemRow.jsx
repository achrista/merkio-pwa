import { useRef, useState } from 'react'
import { Trash2, Plus, Repeat, Bell, Camera, StickyNote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDue, dueTone, stepsCount } from '../utils/todoFormat'
import RescheduleChips from './RescheduleChips'

const BLUE = '#0050AA'

const CATEGORY_COLORS = {
  fruit_veg: '#4CAF50', meat_fish: '#FF5722', drinks: '#2196F3',
  dairy: '#9C27B0', frozen: '#00BCD4', bakery: '#FF9800',
  sweets: '#E91E63', household: '#607D8B', drugstore: '#009688',
  personal: '#8BC34A', work: '#3F51B5', home_todo: '#795548',
  health: '#F44336', finance: '#FFC107', transport: '#9E9E9E',
  communication: '#00BCD4', creative: '#FF4081', learning: '#673AB7',
  other: '#9E9E9E',
}

export const CATEGORY_ICONS = {
  fruit_veg: '🍎', meat_fish: '🥩', drinks: '🥤', dairy: '🥛', frozen: '🧊',
  bakery: '🥖', sweets: '🍬', household: '🧹', drugstore: '💊', personal: '🧴',
  work: '💼', home_todo: '🏠', health: '❤️', finance: '💶', transport: '🚗',
  communication: '📞', creative: '🎨', learning: '📚', other: '📦', other_todo: '📦',
}

export function memberDisplayName(m) {
  return (m?.shortName?.trim()) || (m?.firstName?.trim()) || '?'
}

export function parseAssignedIds(assignedTo) {
  if (!assignedTo) return []
  return String(assignedTo).split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n))
}

function priorityBadge(priority) {
  if (!priority) return null
  const colors = { A: 'bg-red-500', B: 'bg-amber-500', C: 'bg-green-500' }
  return (
    <span className={`text-[10px] w-5 h-5 rounded-full flex items-center justify-center font-bold text-white shrink-0 ${colors[priority] ?? 'bg-gray-400'}`}>
      {priority}
    </span>
  )
}

// Fälligkeit färbt den Namen: überfällig rot, heute orange (mit Uhrzeit minutengenau)
function dueColor(item) {
  const tone = dueTone(item.dueDate, item.dueTime)
  if (tone === 'overdue') return 'text-red-600 font-medium'
  if (tone === 'today') return 'text-orange-500 font-medium'
  return 'text-gray-800'
}

export default function ItemRow({ item, stores, members, listType, onToggle, onDelete, onClick, onStepToggle, onPhoto, onPlan, priceText, subtitle, done }) {
  const { t, i18n } = useTranslation()
  const [stepsOpen, setStepsOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [dragX, setDragX] = useState(0)
  const touch = useRef(null)
  const isTodo = listType === 'todo'
  // Nach rechts wischen öffnet das Umplanen (Abkürzung, im Detail geht es auch ohne)
  const canPlan = isTodo && !done && !!onPlan
  const swipe = canPlan ? {
    onTouchStart: (e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } },
    onTouchMove: (e) => {
      if (!touch.current) return
      const dx = e.touches[0].clientX - touch.current.x
      const dy = Math.abs(e.touches[0].clientY - touch.current.y)
      setDragX(dx > 10 && dx > dy * 1.5 ? Math.min(dx, 90) : 0)
    },
    onTouchEnd: () => {
      if (dragX >= 60) setPlanOpen((v) => !v)
      setDragX(0)
      touch.current = null
    },
    onTouchCancel: () => { setDragX(0); touch.current = null },
  } : {}
  const isShopping = listType === 'shopping'
  // Einkauf (v1.0.22): dringend = priority A, Details = content (eine Zeile)
  const urgent = isShopping && !done && item.priority === 'A'
  const hasNote = isTodo && typeof item.content === 'string' && !!item.content.trim()
  const details = isShopping && typeof item.content === 'string' ? item.content.trim() : ''
  const checked = !!item.checked
  const categoryColor = CATEGORY_COLORS[item.iconKey] ?? '#cbd5e1'
  const emoji = CATEGORY_ICONS[item.iconKey]
  const store = stores?.find((s) => s.storeId === item.storeId)
  const storeName = store ? (store.customName || store.storeName) : null

  const assignedIds = parseAssignedIds(item.assignedTo)
  const assignedNames = assignedIds
    .map((id) => members?.find((m) => m.userId === id))
    .filter(Boolean)
    .map(memberDisplayName)

  const dueStr = item.dueDate ? formatDue(item.dueDate, item.dueTime, t, i18n.language) : null
  const qty = [item.quantity, item.unit].filter(Boolean).join(' ')
  const steps = Array.isArray(item.steps) ? item.steps : []
  const count = stepsCount(steps)
  const allStepsDone = steps.length > 0 && steps.every((s) => s.done)

  const meta = []
  if (subtitle) {
    meta.push(subtitle)
  } else if (isTodo) {
    if (assignedNames.length) meta.push(assignedNames.join(', '))
  } else if (storeName) {
    meta.push(`🏪 ${storeName}`)
  }

  return (
    <div
      className={`bg-white rounded-xl shadow-sm transition-opacity ${done ? 'opacity-50' : ''}`}
      style={canPlan ? { touchAction: 'pan-y', transform: dragX ? `translateX(${dragX}px)` : undefined } : undefined}
      {...swipe}
    >
    <div className="flex items-center px-3 py-2 gap-2.5">
      {/* Category dot */}
      <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: categoryColor }} />

      {/* Priority badge (todo, active only) */}
      {isTodo && !done && priorityBadge(item.priority)}

      {/* Name + meta (click to edit) */}
      <button onClick={onClick} className="flex-1 min-w-0 text-left">
        <div className={`text-sm truncate ${done ? 'line-through text-gray-400' : (isTodo && dueStr ? dueColor(item) : 'text-gray-800')}`}>
          {urgent && (
            <span
              className="inline-block w-2 h-2 rounded-full bg-red-500 mr-1.5 align-middle"
              title={t('item.urgent')}
              aria-label={t('item.urgent')}
            />
          )}
          {emoji && <span className="mr-1">{emoji}</span>}
          {item.name}
          {!isTodo && qty && <span className="text-gray-400 ml-1.5 text-xs">{qty}</span>}
          {priceText && <span className="text-gray-400 ml-1.5 text-xs">· {priceText}</span>}
        </div>
        {details && <div className="text-xs text-gray-400 mt-0.5 truncate">{details}</div>}
        {(meta.length > 0 || hasNote || (isTodo && dueStr)) && (
          <div className="text-xs text-gray-400 mt-0.5 truncate flex items-center gap-1">
            {isTodo && dueStr && (
              <span className="inline-flex items-center gap-1 shrink-0">
                {dueStr}
                {item.recurrence && <Repeat size={11} aria-hidden />}
                {/* Glocke nur, wenn die Erinnerung nicht einfach "zur Uhrzeit" ist */}
                {item.dueTime && item.remindOffset > 0 && <Bell size={11} aria-hidden />}
              </span>
            )}
            {isTodo && dueStr && meta.length > 0 && <span>·</span>}
            {meta.length > 0 && <span className="truncate">{meta.join(' · ')}</span>}
            {hasNote && <StickyNote size={11} className="shrink-0" role="img" aria-label={t('todo.has_note')} />}
          </div>
        )}
      </button>

      {/* Foto am Artikel: Tippen zeigt es groß */}
      {isShopping && item.photoId && onPhoto && (
        <button onClick={onPhoto} title={t('item.show_photo')} aria-label={t('item.show_photo')} className="text-gray-400 hover:text-gray-600 p-0.5 shrink-0">
          <Camera size={16} />
        </button>
      )}

      {/* Schritte: Zähler klappt sie unter der Aufgabe auf */}
      {isTodo && count && !done && (
        <button
          onClick={() => setStepsOpen((v) => !v)}
          className={`text-xs px-2 py-0.5 rounded-full border shrink-0 ${allStepsDone ? 'text-green-700 border-green-300' : 'text-gray-500'}`}
          style={allStepsDone ? undefined : { borderColor: 'var(--pill-border)' }}
          aria-expanded={stepsOpen}
        >
          {allStepsDone ? '✓ ' : ''}{count}
        </button>
      )}

      {/* Trailing control: active → check off; done → restore (+) */}
      {done ? (
        <button
          onClick={onToggle}
          title={t('items.restore')}
          aria-label={t('items.restore')}
          className="w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors hover:bg-blue-50"
          style={{ borderColor: BLUE, color: BLUE }}
        >
          <Plus size={16} />
        </button>
      ) : (
        <button
          onClick={onToggle}
          className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors"
          style={{ borderColor: 'var(--pill-border)', backgroundColor: 'transparent' }}
          aria-label="toggle"
        />
      )}

      {/* Delete (done rows: direktes Löschen ohne Rückfrage, rechts vom „+") */}
      {done && (
        <button
          onClick={onDelete}
          title={t('common.delete')}
          aria-label={t('common.delete')}
          className="text-red-400 hover:text-red-600 p-0.5 transition-colors shrink-0"
        >
          <Trash2 size={16} />
        </button>
      )}
    </div>
    {planOpen && canPlan && (
      <div className="pl-9 pr-3 pb-2">
        <RescheduleChips withDate value={item.dueDate} onPick={(day) => { setPlanOpen(false); onPlan(day) }} />
      </div>
    )}
    {stepsOpen && count && !done && (
      <div className="pl-9 pr-3 pb-2 space-y-1">
        {steps.map((step) => (
          <button
            key={step.id}
            onClick={() => onStepToggle?.(step, !step.done)}
            className="flex items-center gap-2 w-full text-left text-sm py-0.5"
          >
            <span
              className="w-4 h-4 rounded-full border-2 shrink-0"
              style={step.done ? { backgroundColor: BLUE, borderColor: BLUE } : { borderColor: 'var(--pill-border)' }}
            />
            <span className={step.done ? 'line-through text-gray-400' : 'text-gray-700'}>{step.text}</span>
          </button>
        ))}
      </div>
    )}
    </div>
  )
}
