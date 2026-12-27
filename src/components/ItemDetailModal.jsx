import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X, Trash2, Camera } from 'lucide-react'
import api from '../api/client'
import { useItemPhotoUrl } from './ItemPhoto'
import { parsePrice, priceInput } from '../utils/shopping'
import { CATEGORY_ICONS, memberDisplayName, parseAssignedIds } from './ItemRow'
import { splitQuantityAndUnit } from '../utils/itemInput'
import { parseRule } from '../utils/recurrence'
import { planBody } from '../utils/todoFormat'
import StepsEditor from './StepsEditor'
import RescheduleChips from './RescheduleChips'
import ContactChips from './ContactChips'
import MoveListSelect from './MoveListSelect'

const WD = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
const REMIND_PRESETS = [0, 10, 60, 1440]

// Gespeicherte Regel -> Zustand der Auswahl
function repeatState(rule) {
  const r = parseRule(rule)
  if (!r) return { mode: 'none', days: [], n: 2, unit: 'WEEKLY' }
  if (r.interval > 1) return { mode: 'every', days: [], n: r.interval, unit: r.freq === 'YEARLY' ? 'MONTHLY' : r.freq }
  if (r.freq === 'WEEKLY' && r.byDay?.join(',') === 'MO,TU,WE,TH,FR') return { mode: 'weekdays', days: [], n: 2, unit: 'WEEKLY' }
  return { mode: r.freq.toLowerCase(), days: r.byDay ?? [], n: 2, unit: 'WEEKLY' }
}

// Zustand der Auswahl -> Regel ('' = keine). Monatlich bleibt eine gespeicherte Regel mit
// festem Tag erhalten; sonst trägt der Server den Tag der Fälligkeit ein.
function buildRule(st, original) {
  switch (st.mode) {
    case 'daily': return 'FREQ=DAILY'
    case 'weekdays': return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'
    case 'weekly': return st.days.length ? `FREQ=WEEKLY;BYDAY=${WD.filter((d) => st.days.includes(d)).join(',')}` : 'FREQ=WEEKLY'
    case 'monthly': return parseRule(original)?.freq === 'MONTHLY' && parseRule(original).interval === 1 ? original : 'FREQ=MONTHLY'
    case 'yearly': return 'FREQ=YEARLY'
    case 'every': return st.n > 1 ? `FREQ=${st.unit};INTERVAL=${st.n}` : `FREQ=${st.unit}`
    default: return ''
  }
}

function weekdayShort(code, lang) {
  return new Date(2024, 0, 1 + WD.indexOf(code)).toLocaleDateString(lang, { weekday: 'short' })
}

const BLUE = '#0050AA'
const ICON_KEYS = Object.keys(CATEGORY_ICONS)

export default function ItemDetailModal({ item, stores, members, listType, showPrices = false, onClose, onSave, onDelete, onPhotoChanged }) {
  const { t, i18n } = useTranslation()
  const [name, setName] = useState(item.name ?? '')
  const [quantity, setQuantity] = useState([item.quantity, item.unit].filter(Boolean).join(' '))
  const [priority, setPriority] = useState(item.priority ?? 'B')
  const [dueDate, setDueDate] = useState(item.dueDate ? item.dueDate.slice(0, 10) : '')
  const [planned, setPlanned] = useState(false) // Datum über einen Chip gesetzt: Rhythmus bleibt
  const [moveTo, setMoveTo] = useState(null) // { id, name, groupId } | null
  const [storeId, setStoreId] = useState(item.storeId ?? null)
  const [assignedIds, setAssignedIds] = useState(parseAssignedIds(item.assignedTo))
  const [memberQuery, setMemberQuery] = useState('')
  const [iconKey, setIconKey] = useState(item.iconKey ?? '')
  const [content, setContent] = useState(item.content ?? '')
  const [dueTime, setDueTime] = useState(item.dueTime ?? '')
  // Erinnerung: Minuten vorher, null = keine. Neue Uhrzeit ohne Wahl -> "zur Uhrzeit"
  const [remindOffset, setRemindOffset] = useState(item.dueTime ? (item.remindOffset ?? null) : 0)
  const [repeat, setRepeat] = useState(() => repeatState(item.recurrence))
  const [steps, setSteps] = useState(Array.isArray(item.steps) ? item.steps : [])
  // Einkauf (v1.0.22)
  const [price, setPrice] = useState(priceInput(item.priceCents ?? null, i18n.language))
  const [priceError, setPriceError] = useState(false)
  const [urgent, setUrgent] = useState(item.priority === 'A')
  const [photoItem, setPhotoItem] = useState(item) // aktueller Stand nach Hochladen/Entfernen
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const fileRef = useRef(null)
  const thumbUrl = useItemPhotoUrl(photoItem, true)

  const isTodo = listType === 'todo'
  const isShopping = listType === 'shopping'

  async function uploadPhoto(file) {
    if (!file) return
    setPhotoBusy(true)
    setPhotoError('')
    try {
      const res = await api.put(`/items/${item.id}/photo`, file, { headers: { 'Content-Type': file.type || 'image/jpeg' } })
      setPhotoItem(res.data.item)
      onPhotoChanged?.(res.data.item)
    } catch (err) {
      setPhotoError(err.response?.data?.error || t('item.photo_failed'))
    } finally {
      setPhotoBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function removePhoto() {
    setPhotoBusy(true)
    try {
      const res = await api.delete(`/items/${item.id}/photo`)
      setPhotoItem(res.data.item)
      onPhotoChanged?.(res.data.item)
    } catch {
      setPhotoError(t('item.photo_failed'))
    } finally {
      setPhotoBusy(false)
    }
  }
  const activeStores = (stores ?? []).filter((s) => s.active)
  // Always include the currently assigned store, even if it is inactive/removed,
  // so it stays visible and changeable.
  const pickerStores = [...activeStores]
  if (item.storeId && !pickerStores.some((s) => s.storeId === item.storeId)) {
    const assigned = (stores ?? []).find((s) => s.storeId === item.storeId)
    if (assigned) pickerStores.push(assigned)
  }
  const availableMembers = (members ?? []).filter(
    (m) => !assignedIds.includes(m.userId) &&
      (!memberQuery.trim() || memberDisplayName(m).toLowerCase().includes(memberQuery.trim().toLowerCase()))
  )

  function handleSave() {
    const patch = {
      name: name.trim(),
      iconKey: iconKey || null,
      content: content.trim() || null,
    }
    if (isTodo) {
      patch.priority = priority
      const rule = buildRule(repeat, item.recurrence)
      const sameRule = rule === (item.recurrence ?? '')
      if (dueDate !== (item.dueDate?.slice(0, 10) ?? '')) {
        Object.assign(patch, planned && sameRule ? planBody(item, dueDate) : { dueDate: dueDate || null })
      }
      patch.assignedTo = assignedIds.length ? assignedIds.join(',') : null
      const time = dueDate ? dueTime : ''
      if (time !== (item.dueTime ?? '')) patch.dueTime = time
      // Bei neu gesetzter Uhrzeit immer mitschicken - sonst würde der Server "keine" zu "zur Uhrzeit" machen
      if (time && (!item.dueTime || remindOffset !== (item.remindOffset ?? null))) patch.remindOffset = remindOffset
      if (!sameRule) patch.recurrence = rule
      const cleanSteps = steps.filter((st) => st.text.trim()).map((st) => ({ ...st, text: st.text.trim() }))
      if (JSON.stringify(cleanSteps) !== JSON.stringify(item.steps ?? [])) patch.steps = cleanSteps
    } else {
      const qty = splitQuantityAndUnit(quantity)
      patch.quantity = qty.quantity
      patch.unit = qty.unit
      patch.storeId = storeId ?? null
      if (isShopping) {
        patch.priority = urgent ? 'A' : 'B'
        if (showPrices) {
          const cents = parsePrice(price)
          if (cents === undefined) { setPriceError(true); return }
          if (cents !== (item.priceCents ?? null)) patch.priceCents = cents
        }
      }
    }
    onSave(patch, moveTo)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <button onClick={onClose} className="text-gray-500"><X size={20} /></button>
          <span className="flex-1 font-semibold text-gray-800 truncate">{item.name}</span>
          <button onClick={onDelete} className="text-red-500 p-1 hover:bg-red-50 rounded"><Trash2 size={18} /></button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('common.name')}
            className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
          />

          {isTodo && <ContactChips name={name} note={content} />}

          {/* Shopping: quantity + store chips */}
          {!isTodo && (
            <>
              <input
                type="text"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder={t('items.quantity_placeholder')}
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
              />
              {pickerStores.length > 0 && (
                <div>
                  <div className="text-xs text-gray-500 mb-1.5">{t('settings.stores_button')}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {/* No store */}
                    <button
                      onClick={() => setStoreId(null)}
                      className="text-sm px-3 py-1.5 rounded-full border transition-colors"
                      style={storeId == null
                        ? { backgroundColor: BLUE, color: '#fff', borderColor: BLUE }
                        : { color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
                    >
                      {t('items.no_store')}
                    </button>
                    {pickerStores.map((s) => {
                      const sel = storeId === s.storeId
                      return (
                        <button
                          key={s.storeId}
                          onClick={() => setStoreId(sel ? null : s.storeId)}
                          className="text-sm px-3 py-1.5 rounded-full border-2 transition-colors font-medium"
                          style={sel
                            ? { backgroundColor: BLUE, color: '#fff', borderColor: BLUE }
                            : { color: BLUE, borderColor: BLUE, backgroundColor: 'var(--pill-bg)' }}
                        >
                          {s.customName || s.storeName}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Todo: priority + due + assignees */}
          {isTodo && (
            <>
              <div>
                <div className="text-xs text-gray-500 mb-1">{t('items.priority_label')}</div>
                <div className="flex gap-2">
                  {['A', 'B', 'C'].map((p) => (
                    <button
                      key={p}
                      onClick={() => setPriority(p)}
                      className="flex-1 py-1.5 rounded-lg text-sm font-semibold border transition-colors"
                      style={priority === p
                        ? { backgroundColor: BLUE, color: '#fff', borderColor: BLUE }
                        : { color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500 mb-1">{t('items.due_label')}</div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => { setDueDate(e.target.value); setPlanned(false) }}
                    className="flex-1 border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                  />
                  {dueDate && (
                    <input
                      type="time"
                      value={dueTime}
                      onChange={(e) => setDueTime(e.target.value)}
                      aria-label={t('todo.time_label')}
                      className="w-28 border border-gray-300 rounded-lg px-2 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                    />
                  )}
                  {dueDate && (
                    <button onClick={() => { setDueDate(''); setDueTime(''); setPlanned(false) }} title={t('todo.remove_date')} aria-label={t('todo.remove_date')} className="text-red-500 px-2 py-1 text-sm">✕</button>
                  )}
                </div>
                <div className="mt-2">
                  <RescheduleChips value={dueDate} onPick={(day) => { setDueDate(day); setPlanned(true) }} />
                </div>
              </div>

              {/* Erinnerung: nur mit Uhrzeit */}
              {dueDate && dueTime && (
                <div>
                  <div className="text-xs text-gray-500 mb-1">{t('todo.reminder_label')}</div>
                  <select
                    value={remindOffset === null ? 'none' : String(remindOffset)}
                    onChange={(e) => setRemindOffset(e.target.value === 'none' ? null : Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-blue-500"
                  >
                    {[...REMIND_PRESETS, ...(remindOffset !== null && !REMIND_PRESETS.includes(remindOffset) ? [remindOffset] : [])].map((m) => (
                      <option key={m} value={String(m)}>
                        {m === 0 ? t('todo.reminder_at_time') : m === 10 ? t('todo.reminder_10m') : m === 60 ? t('todo.reminder_1h') : m === 1440 ? t('todo.reminder_1d') : t('todo.reminder_custom', { n: m })}
                      </option>
                    ))}
                    <option value="none">{t('todo.reminder_none')}</option>
                  </select>
                </div>
              )}

              {/* Wiederholung */}
              <div>
                <div className="text-xs text-gray-500 mb-1">{t('todo.repeat_label')}</div>
                <select
                  value={repeat.mode}
                  onChange={(e) => setRepeat({ ...repeat, mode: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="none">{t('todo.repeat_none')}</option>
                  <option value="daily">{t('todo.repeat_daily')}</option>
                  <option value="weekdays">{t('todo.repeat_weekdays')}</option>
                  <option value="weekly">{t('todo.repeat_weekly')}</option>
                  <option value="monthly">{t('todo.repeat_monthly')}</option>
                  <option value="yearly">{t('todo.repeat_yearly')}</option>
                  <option value="every">{t('todo.repeat_every')}</option>
                </select>
                {repeat.mode === 'weekly' && (
                  <div className="flex gap-1 mt-2">
                    {WD.map((d) => {
                      const on = repeat.days.includes(d)
                      return (
                        <button
                          key={d}
                          onClick={() => setRepeat({ ...repeat, days: on ? repeat.days.filter((x) => x !== d) : [...repeat.days, d] })}
                          className="flex-1 py-1 rounded-lg text-xs border transition-colors"
                          style={on ? { backgroundColor: BLUE, color: '#fff', borderColor: BLUE } : { color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
                        >
                          {weekdayShort(d, i18n.language)}
                        </button>
                      )
                    })}
                  </div>
                )}
                {repeat.mode === 'every' && (
                  <div className="flex gap-2 mt-2">
                    <input
                      type="number"
                      min={2}
                      max={365}
                      value={repeat.n}
                      onChange={(e) => setRepeat({ ...repeat, n: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })}
                      className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                    />
                    <select
                      value={repeat.unit}
                      onChange={(e) => setRepeat({ ...repeat, unit: e.target.value })}
                      className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="DAILY">{t('todo.repeat_every_days')}</option>
                      <option value="WEEKLY">{t('todo.repeat_every_weeks')}</option>
                      <option value="MONTHLY">{t('todo.repeat_every_months')}</option>
                    </select>
                  </div>
                )}
              </div>

              <StepsEditor steps={steps} onChange={setSteps} />

              <MoveListSelect listId={item.listId} value={moveTo} onChange={setMoveTo} assignedIds={assignedIds} members={members} />

              {/* Assignees */}
              {(members?.length ?? 0) > 0 && (
                <div>
                  <div className="text-xs text-gray-500 mb-1.5">{t('items.search_person')}</div>
                  {assignedIds.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {assignedIds.map((id) => {
                        const m = members.find((x) => x.userId === id)
                        return (
                          <button
                            key={id}
                            onClick={() => setAssignedIds(assignedIds.filter((x) => x !== id))}
                            className="text-sm px-3 py-1 rounded-full text-white flex items-center gap-1"
                            style={{ backgroundColor: BLUE }}
                          >
                            {m ? memberDisplayName(m) : id}
                            <span className="text-xs">✕</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <input
                    type="text"
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder={t('items.search_person')}
                    className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                  />
                  {memberQuery.trim() && availableMembers.length > 0 && (
                    <div className="mt-1 border border-gray-200 rounded-lg overflow-hidden">
                      {availableMembers.map((m) => (
                        <button
                          key={m.userId}
                          onClick={() => { setAssignedIds([...assignedIds, m.userId]); setMemberQuery('') }}
                          className="block w-full text-left px-4 py-2 text-sm hover:bg-blue-50"
                        >
                          {memberDisplayName(m)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Einkauf: Details (eine Zeile), sonst Notiz */}
          {isShopping ? (
            <div>
              <div className="text-xs text-gray-500 mb-1">{t('item.details')}</div>
              <input
                type="text"
                value={content}
                maxLength={120}
                onChange={(e) => setContent(e.target.value.replace(/\n/g, ' '))}
                placeholder={t('item.details_placeholder')}
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          ) : (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('items.note_placeholder')}
              rows={2}
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500 resize-none"
            />
          )}

          {isShopping && (
            <>
              {showPrices && (
                <div>
                  <div className="text-xs text-gray-500 mb-1">{t('prices.label')}</div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={price}
                    onChange={(e) => { setPrice(e.target.value); setPriceError(false) }}
                    placeholder={t('prices.placeholder')}
                    className={`w-40 border rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500 ${priceError ? 'border-red-400' : 'border-gray-300'}`}
                  />
                  {priceError && <div className="text-xs text-red-500 mt-1">{t('prices.invalid')}</div>}
                </div>
              )}

              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="mt-1" style={{ accentColor: '#ef4444' }} />
                <span>
                  <span className="text-sm text-gray-800 flex items-center gap-1.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-red-500" />{t('item.urgent')}
                  </span>
                  <span className="block text-xs text-gray-400">{t('item.urgent_hint')}</span>
                </span>
              </label>

              <div>
                <div className="text-xs text-gray-500 mb-1.5">{t('item.photo')}</div>
                <div className="flex items-center gap-3">
                  {thumbUrl && <img src={thumbUrl} alt="" className="w-16 h-16 rounded-lg object-cover" />}
                  <div className="flex flex-col items-start gap-1">
                    <button
                      onClick={() => fileRef.current?.click()}
                      disabled={photoBusy}
                      className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border disabled:opacity-50"
                      style={{ color: BLUE, borderColor: BLUE }}
                    >
                      <Camera size={15} />
                      {photoBusy ? t('item.photo_uploading') : photoItem.photoId ? t('item.photo_replace') : t('item.photo_add')}
                    </button>
                    {photoItem.photoId && !photoBusy && (
                      <button onClick={removePhoto} className="text-xs text-red-500">{t('item.photo_remove')}</button>
                    )}
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => uploadPhoto(e.target.files?.[0])}
                  />
                </div>
                {photoError && <div className="text-xs text-red-500 mt-1">{photoError}</div>}
              </div>
            </>
          )}

          {/* Category icon */}
          <div>
            <div className="text-xs text-gray-500 mb-1">{t('items.category_icon')}</div>
            <div className="flex flex-wrap gap-1.5">
              {ICON_KEYS.map((key) => (
                <button
                  key={key}
                  onClick={() => setIconKey(key === iconKey ? '' : key)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-lg border transition-colors"
                  style={iconKey === key
                    ? { borderColor: BLUE, backgroundColor: 'var(--pill-sel-bg)' }
                    : { borderColor: 'var(--pill-border)' }}
                >
                  {CATEGORY_ICONS[key]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600">{t('common.cancel')}</button>
          <button
            onClick={handleSave}
            disabled={!name.trim()}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: BLUE }}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
