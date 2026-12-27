import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { addDaysStr, nextMondayStr, todayStr } from '../utils/todoFormat'

const BLUE = '#0050AA'

/**
 * Heute · Morgen · Nächste Woche, mit `withDate` auch "Datum …" und ✕.
 * onPick bekommt "YYYY-MM-DD" oder null (Datum entfernen).
 */
export default function RescheduleChips({ value, onPick, withDate = false }) {
  const { t } = useTranslation()
  const dateRef = useRef(null)
  const today = todayStr()
  const day = value ? value.slice(0, 10) : ''
  const options = [
    [today, t('todo.today')],
    [addDaysStr(today, 1), t('todo.tomorrow')],
    [nextMondayStr(today), t('todo.next_week')],
  ]
  // Sonntags ist "Nächste Woche" auch morgen: nur einen Chip hervorheben
  const selected = options.findIndex(([d]) => d === day)
  const chip = 'text-xs px-2.5 py-1 rounded-full border transition-colors'
  const idle = { color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }

  function openPicker() {
    const el = dateRef.current
    try { el.showPicker() } catch { el.focus(); el.click() }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {options.map(([d, label], i) => (
        <button
          key={label}
          type="button"
          onClick={() => onPick(d)}
          className={chip}
          style={i === selected ? { backgroundColor: BLUE, color: '#fff', borderColor: BLUE } : idle}
        >
          {label}
        </button>
      ))}
      {withDate && (
        <span className="relative">
          <button type="button" onClick={openPicker} className={chip} style={idle}>{t('todo.pick_date')}</button>
          <input
            ref={dateRef}
            type="date"
            tabIndex={-1}
            aria-hidden
            value={day}
            onChange={(e) => e.target.value && onPick(e.target.value)}
            className="absolute inset-0 opacity-0 pointer-events-none"
          />
        </span>
      )}
      {withDate && day && (
        <button type="button" onClick={() => onPick(null)} title={t('todo.remove_date')} aria-label={t('todo.remove_date')} className="text-red-500 px-1.5 text-sm">✕</button>
      )}
    </div>
  )
}
