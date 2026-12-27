// Anzeige der To-do-Termine: "Heute 19:00", "Di, 15.12.", "↻ jeden Di".

import { parseRule } from './recurrence'
import { localDay } from './dateParse'

const WD = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

function fromDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

export function todayStr(now = new Date()) { return localDay(now) }
export function addDaysStr(s, n) { const d = fromDay(s); d.setDate(d.getDate() + n); return localDay(d) }

/** Kommender Montag. Sonntags der darauf, sonst wäre „Nächste Woche“ dasselbe wie „Morgen“. */
export function nextMondayStr(today = todayStr()) {
  return addDaysStr(today, 8 - fromDay(today).getDay())
}

/**
 * Änderung für schnelles Umplanen. Bei einer Wiederholung geht der ursprüngliche Termin mit,
 * damit einmaliges Verschieben den Rhythmus nicht ändert.
 */
export function planBody(item, dueDate) {
  const from = item.recurAnchor || item.dueDate?.slice(0, 10)
  return dueDate && item.recurrence && from ? { dueDate, recurAnchor: from } : { dueDate }
}

/** Rückgängig, nachdem eine wiederkehrende Aufgabe beim Abhaken weitergesprungen ist. */
export function undoTickBody({ previousDueDate, previousRecurAnchor }) {
  return { dueDate: previousDueDate, recurAnchor: previousRecurAnchor || previousDueDate }
}

/** Ansicht „Nach Fälligkeit“: Datum, Uhrzeit, Priorität, Position. Ohne Datum/Uhrzeit zuletzt. */
export function compareByDue(a, b) {
  const key = (i) => [i.dueDate?.slice(0, 10) || '9999', i.dueTime || '99', i.priority || 'Z'].join(' ')
  const ka = key(a)
  const kb = key(b)
  return ka < kb ? -1 : ka > kb ? 1 : (a.position - b.position) || (a.id - b.id)
}

/** Kurz für Zeile und Hinweise: "Heute", "Morgen", "Di, 15.12." (+ Uhrzeit). */
export function formatDue(dueDate, dueTime, t, lang, now = new Date()) {
  if (!dueDate) return ''
  const day = dueDate.slice(0, 10)
  const today = todayStr(now)
  let label
  if (day === today) label = t('todo.today')
  else if (day === addDaysStr(today, 1)) label = t('todo.tomorrow')
  else {
    const d = fromDay(day)
    const sameYear = d.getFullYear() === now.getFullYear()
    label = d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'numeric', ...(sameYear ? {} : { year: '2-digit' }) })
  }
  return dueTime ? `${label} ${dueTime}` : label
}

/** Farbe der Fälligkeit: überfällig rot, heute orange. Mit Uhrzeit genau, sonst tageweise. */
export function dueTone(dueDate, dueTime, now = new Date()) {
  if (!dueDate) return null
  const day = dueDate.slice(0, 10)
  const today = todayStr(now)
  if (day < today) return 'overdue'
  if (day > today) return null
  if (dueTime) {
    const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    if (dueTime < nowTime) return 'overdue'
  }
  return 'today'
}

function weekdayName(code, lang) {
  // 2024-01-01 war ein Montag
  const d = new Date(2024, 0, 1 + WD.indexOf(code))
  return d.toLocaleDateString(lang, { weekday: 'short' })
}

/** Wiederholung als kurzer Text: "täglich", "jeden Di, Do", "alle 2 Wochen". */
export function recurrenceLabel(rule, t, lang) {
  const r = parseRule(rule)
  if (!r) return ''
  if (r.freq === 'WEEKLY' && r.byDay?.join(',') === 'MO,TU,WE,TH,FR' && r.interval === 1) return t('todo.repeat_short_weekdays')
  if (r.interval > 1) {
    const unit = { DAILY: 'days', WEEKLY: 'weeks', MONTHLY: 'months', YEARLY: 'years' }[r.freq]
    return t(`todo.repeat_short_every_${unit}`, { n: r.interval })
  }
  if (r.freq === 'WEEKLY' && r.byDay?.length) {
    return t('todo.repeat_short_weekly_on', { days: r.byDay.map((c) => weekdayName(c, lang)).join(', ') })
  }
  return t(`todo.repeat_short_${r.freq.toLowerCase()}`)
}

/** Schritte als "2/5", oder '' ohne Schritte. */
export function stepsCount(steps) {
  if (!Array.isArray(steps) || !steps.length) return ''
  return `${steps.filter((s) => s.done).length}/${steps.length}`
}

export function newStepId() {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
