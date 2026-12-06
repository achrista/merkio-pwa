// Datum, Uhrzeit und Wiederholung im Text einer Aufgabe erkennen:
// "Müll raus jeden Di 19 Uhr" -> { name: "Müll raus", recurrence: "FREQ=WEEKLY;BYDAY=TU", dueDate, dueTime: "19:00" }
//
// Regelbasiert, ohne Server: sofort, offline, vorhersehbar. Erkannt wird nur am ANFANG
// oder ENDE des Textes, damit "Termin Montag absagen" nicht zerlegt wird. Am Anfang nur
// lange Wochentagsnamen ("Freitag", nicht "Fr"). Gleiche Regeln in Android
// (DateParse.kt); beide prüfen testdata/date-parse.json.

import { firstOccurrence, nextOccurrence } from './recurrence'

const WD = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

// Wochentage: kurz (nur am Ende) und lang, je Sprache -> MO..SU
const WEEKDAYS = {
  de: {
    long: { montag: 'MO', dienstag: 'TU', mittwoch: 'WE', donnerstag: 'TH', freitag: 'FR', samstag: 'SA', sonntag: 'SU' },
    short: { mo: 'MO', di: 'TU', mi: 'WE', do: 'TH', fr: 'FR', sa: 'SA', so: 'SU' },
    plural: { montags: 'MO', dienstags: 'TU', mittwochs: 'WE', donnerstags: 'TH', freitags: 'FR', samstags: 'SA', sonntags: 'SU' },
  },
  en: {
    long: { monday: 'MO', tuesday: 'TU', wednesday: 'WE', thursday: 'TH', friday: 'FR', saturday: 'SA', sunday: 'SU' },
    short: { mon: 'MO', tue: 'TU', tues: 'TU', wed: 'WE', thu: 'TH', thur: 'TH', thurs: 'TH', fri: 'FR', sat: 'SA', sun: 'SU' },
    plural: { mondays: 'MO', tuesdays: 'TU', wednesdays: 'WE', thursdays: 'TH', fridays: 'FR', saturdays: 'SA', sundays: 'SU' },
  },
  fr: {
    long: { lundi: 'MO', mardi: 'TU', mercredi: 'WE', jeudi: 'TH', vendredi: 'FR', samedi: 'SA', dimanche: 'SU' },
    short: { lun: 'MO', mar: 'TU', mer: 'WE', jeu: 'TH', ven: 'FR', sam: 'SA', dim: 'SU' },
    plural: { lundis: 'MO', mardis: 'TU', mercredis: 'WE', jeudis: 'TH', vendredis: 'FR', samedis: 'SA', dimanches: 'SU' },
  },
}

const MONTHS = {
  de: { januar: 1, jan: 1, februar: 2, feb: 2, märz: 3, maerz: 3, mär: 3, april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12 },
  en: { january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12 },
  fr: { janvier: 1, janv: 1, février: 2, fevrier: 2, févr: 2, mars: 3, avril: 4, avr: 4, mai: 5, juin: 6, juillet: 7, juil: 7, août: 8, aout: 8, septembre: 9, sept: 9, octobre: 10, oct: 10, novembre: 11, nov: 11, décembre: 12, decembre: 12, déc: 12 },
}

const NUMBER_WORDS = {
  de: { ein: 1, einen: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12 },
  en: { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 },
  fr: { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12 },
}

const alt = (obj) => Object.keys(obj).sort((a, b) => b.length - a.length).join('|')
// Kurze Wochentage nur groß geschrieben ("Fr", nicht "fr"): sonst wäre "mach das so"
// ein Sonntag und "la mer" ein Mittwoch.
const altCap = (obj) => Object.keys(obj).sort((a, b) => b.length - a.length)
  .map((k) => k[0].toUpperCase() + k.slice(1)).join('|')

// ── Kalender ────────────────────────────────────────────────────────────────

function pad(n) { return String(n).padStart(2, '0') }
export function localDay(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
function fromDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
function addDays(s, n) { const d = fromDay(s); d.setDate(d.getDate() + n); return localDay(d) }
function weekdayIndex(s) { return (fromDay(s).getDay() + 6) % 7 } // Mo = 0

function validDate(y, m, d) {
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

// Tag/Monat ohne Jahr: dieses Jahr, liegt es zurück, nächstes
function dayMonth(d, m, y, today) {
  if (y !== undefined) {
    const year = y < 100 ? 2000 + y : y
    return validDate(year, m, d) ? `${year}-${pad(m)}-${pad(d)}` : null
  }
  const thisYear = Number(today.slice(0, 4))
  if (!validDate(thisYear, m, d)) return null
  const candidate = `${thisYear}-${pad(m)}-${pad(d)}`
  return candidate >= today ? candidate : (validDate(thisYear + 1, m, d) ? `${thisYear + 1}-${pad(m)}-${pad(d)}` : null)
}

// Nächster kommender Wochentag (heute zählt nicht)
function upcoming(code, today) {
  const diff = (WD.indexOf(code) - weekdayIndex(today) + 7) % 7 || 7
  return addDays(today, diff)
}

function num(word, lang) {
  if (/^\d+$/.test(word)) return Number(word)
  return NUMBER_WORDS[lang][word.toLowerCase()] ?? null
}

function time(h, m = 0) {
  if (h > 23 || m > 59) return null
  return `${pad(h)}:${pad(m)}`
}

// ── Bausteine je Sprache ────────────────────────────────────────────────────
// Jeder Baustein: kind (recurrence|time|date|relative|weekday), re (ohne Anker),
// read(match, ctx) -> Wert oder null, startOk (darf am Textanfang stehen).

function atoms(lang) {
  const wd = WEEKDAYS[lang]
  const mon = alt(MONTHS[lang])
  const nw = `\\d+|${alt(NUMBER_WORDS[lang])}`
  const unitRule = (unit) => {
    const u = unit.toLowerCase()
    if (/^(tag|tage|tagen|day|days|jour|jours)$/.test(u)) return 'DAILY'
    if (/^(woche|wochen|week|weeks|semaine|semaines)$/.test(u)) return 'WEEKLY'
    if (/^(monat|monate|monaten|month|months|mois)$/.test(u)) return 'MONTHLY'
    return 'YEARLY'
  }
  const every = (m) => {
    const n = num(m[1], lang)
    if (!n || n > 365) return null
    const freq = unitRule(m[2])
    return n === 1 ? `FREQ=${freq}` : `FREQ=${freq};INTERVAL=${n}`
  }
  const weekdaysRule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'
  const byDay = (code) => `FREQ=WEEKLY;BYDAY=${code}`
  const allWd = { ...wd.long, ...wd.short }
  const ctxTime = (h, m, ampm) => {
    let hour = Number(h)
    const minute = m ? Number(m) : 0
    if (ampm) {
      const pm = /^p/i.test(ampm)
      if (hour < 1 || hour > 12) return null
      hour = (hour % 12) + (pm ? 12 : 0)
    }
    return time(hour, minute)
  }

  if (lang === 'en') {
    return [
      { kind: 'recurrence', re: `every\\s+(${nw})\\s+(days?|weeks?|months?|years?)`, read: every },
      { kind: 'recurrence', re: `(?:daily|every\\s+day|each\\s+day)`, read: () => 'FREQ=DAILY' },
      { kind: 'recurrence', re: `(?:on\\s+)?(?:weekdays|every\\s+weekday)`, read: () => weekdaysRule },
      { kind: 'recurrence', re: `(?:weekly|every\\s+week)`, read: () => 'FREQ=WEEKLY' },
      { kind: 'recurrence', re: `(?:monthly|every\\s+month)`, read: () => 'FREQ=MONTHLY' },
      { kind: 'recurrence', re: `(?:yearly|annually|every\\s+year)`, read: () => 'FREQ=YEARLY' },
      { kind: 'recurrence', re: `every\\s+(${alt(allWd)})`, read: (m) => byDay(allWd[m[1].toLowerCase()]) },
      { kind: 'recurrence', re: `(?:on\\s+)?(${alt(wd.plural)})`, read: (m) => byDay(wd.plural[m[1].toLowerCase()]) },
      { kind: 'time', re: `(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)`, read: (m) => ctxTime(m[1], m[2], m[3]) },
      { kind: 'time', re: `at\\s+(\\d{1,2})(?::(\\d{2}))?`, read: (m) => ctxTime(m[1], m[2]) },
      { kind: 'time', re: `(\\d{1,2}):(\\d{2})`, read: (m) => ctxTime(m[1], m[2]), startOk: true },
      { kind: 'date', re: `(?:on\\s+|by\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?`, read: (m, c) => dayMonth(+m[1], +m[2], m[3] ? +m[3] : undefined, c.today), startOk: true },
      { kind: 'date', re: `(?:on\\s+|by\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mon})`, read: (m, c) => dayMonth(+m[1], MONTHS.en[m[2].toLowerCase()], undefined, c.today), startOk: true },
      { kind: 'date', re: `(?:on\\s+|by\\s+)?(${mon})\\s+(\\d{1,2})(?:st|nd|rd|th)?`, read: (m, c) => dayMonth(+m[2], MONTHS.en[m[1].toLowerCase()], undefined, c.today), startOk: true },
      { kind: 'relative', re: `(?:today|tonight)`, read: (m, c) => c.today, startOk: true },
      { kind: 'relative', re: `(?:the\\s+)?day\\s+after\\s+tomorrow`, read: (m, c) => addDays(c.today, 2), startOk: true },
      { kind: 'relative', re: `tomorrow`, read: (m, c) => addDays(c.today, 1), startOk: true },
      { kind: 'relative', re: `in\\s+(${nw})\\s+days?`, read: (m, c) => { const n = num(m[1], 'en'); return n ? addDays(c.today, n) : null } },
      { kind: 'relative', re: `in\\s+(${nw})\\s+weeks?`, read: (m, c) => { const n = num(m[1], 'en'); return n ? addDays(c.today, 7 * n) : null } },
      { kind: 'relative', re: `next\\s+week`, read: (m, c) => upcoming('MO', c.today), startOk: true },
      { kind: 'weekday', re: `(?:on\\s+|by\\s+)?(?:next\\s+)?(${alt(wd.long)})`, read: (m, c) => upcoming(wd.long[m[1].toLowerCase()], c.today), startOk: true },
      { kind: 'weekday', re: `(?:[Oo]n\\s+|[Bb]y\\s+)?(?:[Nn]ext\\s+)?(${altCap(wd.short)})\\.?`, cs: true, read:(m, c) => upcoming(wd.short[m[1].toLowerCase()], c.today) },
    ]
  }

  if (lang === 'fr') {
    return [
      { kind: 'recurrence', re: `(?:tous|toutes)\\s+les\\s+(${nw})\\s+(jours|semaines|mois|ans)`, read: every },
      { kind: 'recurrence', re: `(?:tous\\s+les\\s+jours|chaque\\s+jour|quotidiennement)`, read: () => 'FREQ=DAILY' },
      { kind: 'recurrence', re: `(?:en\\s+semaine|les\\s+jours\\s+de\\s+semaine)`, read: () => weekdaysRule },
      { kind: 'recurrence', re: `(?:chaque\\s+semaine|toutes\\s+les\\s+semaines|hebdomadaire)`, read: () => 'FREQ=WEEKLY' },
      { kind: 'recurrence', re: `(?:chaque\\s+mois|tous\\s+les\\s+mois|mensuellement)`, read: () => 'FREQ=MONTHLY' },
      { kind: 'recurrence', re: `(?:chaque\\s+année|tous\\s+les\\s+ans|annuellement)`, read: () => 'FREQ=YEARLY' },
      { kind: 'recurrence', re: `chaque\\s+(${alt(wd.long)})`, read: (m) => byDay(wd.long[m[1].toLowerCase()]) },
      { kind: 'recurrence', re: `tous\\s+les\\s+(${alt(wd.plural)})`, read: (m) => byDay(wd.plural[m[1].toLowerCase()]) },
      { kind: 'time', re: `(?:à\\s+)?(\\d{1,2})\\s*h\\s*(\\d{2})?`, read: (m) => ctxTime(m[1], m[2]) },
      { kind: 'time', re: `à\\s+(\\d{1,2})(?::(\\d{2}))?`, read: (m) => ctxTime(m[1], m[2]) },
      { kind: 'time', re: `(\\d{1,2}):(\\d{2})`, read: (m) => ctxTime(m[1], m[2]), startOk: true },
      { kind: 'date', re: `(?:le\\s+|pour\\s+le\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?`, read: (m, c) => dayMonth(+m[1], +m[2], m[3] ? +m[3] : undefined, c.today), startOk: true },
      { kind: 'date', re: `(?:le\\s+|pour\\s+le\\s+)?(\\d{1,2})(?:er)?\\s+(${mon})`, read: (m, c) => dayMonth(+m[1], MONTHS.fr[m[2].toLowerCase()], undefined, c.today), startOk: true },
      { kind: 'relative', re: `(?:aujourd'hui|aujourd’hui|ce\\s+soir)`, read: (m, c) => c.today, startOk: true },
      { kind: 'relative', re: `après-demain`, read: (m, c) => addDays(c.today, 2), startOk: true },
      { kind: 'relative', re: `demain`, read: (m, c) => addDays(c.today, 1), startOk: true },
      { kind: 'relative', re: `dans\\s+(${nw})\\s+jours`, read: (m, c) => { const n = num(m[1], 'fr'); return n ? addDays(c.today, n) : null } },
      { kind: 'relative', re: `dans\\s+(${nw})\\s+semaines?`, read: (m, c) => { const n = num(m[1], 'fr'); return n ? addDays(c.today, 7 * n) : null } },
      { kind: 'relative', re: `(?:la\\s+)?semaine\\s+prochaine`, read: (m, c) => upcoming('MO', c.today), startOk: true },
      { kind: 'weekday', re: `(?:pour\\s+)?(${alt(wd.long)})(?:\\s+prochain)?`, read: (m, c) => upcoming(wd.long[m[1].toLowerCase()], c.today), startOk: true },
      { kind: 'weekday', re: `(${altCap(wd.short)})\\.?`, cs: true, read:(m, c) => upcoming(wd.short[m[1].toLowerCase()], c.today) },
    ]
  }

  // Deutsch
  return [
    { kind: 'recurrence', re: `alle\\s+(${nw})\\s+(tage|wochen|monate|jahre)`, read: every },
    { kind: 'recurrence', re: `(?:täglich|jeden\\s+tag)`, read: () => 'FREQ=DAILY' },
    { kind: 'recurrence', re: `(?:werktags|an\\s+werktagen|jeden\\s+werktag)`, read: () => weekdaysRule },
    { kind: 'recurrence', re: `(?:wöchentlich|jede\\s+woche)`, read: () => 'FREQ=WEEKLY' },
    { kind: 'recurrence', re: `(?:monatlich|jeden\\s+monat)`, read: () => 'FREQ=MONTHLY' },
    { kind: 'recurrence', re: `(?:jährlich|jedes\\s+jahr)`, read: () => 'FREQ=YEARLY' },
    { kind: 'recurrence', re: `jeden\\s+(${alt(allWd)})\\.?`, read: (m) => byDay(allWd[m[1].toLowerCase()]) },
    { kind: 'recurrence', re: `(${alt(wd.plural)})`, read: (m) => byDay(wd.plural[m[1].toLowerCase()]) },
    { kind: 'time', re: `(?:um\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*uhr`, read: (m) => ctxTime(m[1], m[2]) },
    { kind: 'time', re: `um\\s+(\\d{1,2})(?::(\\d{2}))?`, read: (m) => ctxTime(m[1], m[2]) },
    { kind: 'time', re: `(\\d{1,2}):(\\d{2})`, read: (m) => ctxTime(m[1], m[2]), startOk: true },
    { kind: 'date', re: `(?:am\\s+|bis\\s+(?:zum\\s+)?)?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?`, read: (m, c) => dayMonth(+m[1], +m[2], m[3] ? +m[3] : undefined, c.today), startOk: true },
    { kind: 'date', re: `(?:am\\s+|bis\\s+(?:zum\\s+)?)?(\\d{1,2})\\.\\s*(${mon})`, read: (m, c) => dayMonth(+m[1], MONTHS.de[m[2].toLowerCase()], undefined, c.today), startOk: true },
    { kind: 'relative', re: `heute`, read: (m, c) => c.today, startOk: true },
    { kind: 'relative', re: `übermorgen`, read: (m, c) => addDays(c.today, 2), startOk: true },
    { kind: 'relative', re: `morgen`, read: (m, c) => addDays(c.today, 1), startOk: true },
    { kind: 'relative', re: `in\\s+(${nw})\\s+tagen`, read: (m, c) => { const n = num(m[1], 'de'); return n ? addDays(c.today, n) : null } },
    { kind: 'relative', re: `in\\s+(${nw})\\s+wochen?`, read: (m, c) => { const n = num(m[1], 'de'); return n ? addDays(c.today, 7 * n) : null } },
    { kind: 'relative', re: `nächste\\s+woche`, read: (m, c) => upcoming('MO', c.today), startOk: true },
    { kind: 'weekday', re: `(?:am\\s+|bis\\s+)?(?:nächsten\\s+)?(${alt(wd.long)})`, read: (m, c) => upcoming(wd.long[m[1].toLowerCase()], c.today), startOk: true },
    { kind: 'weekday', re: `(?:am\\s+|bis\\s+)?(${altCap(wd.short)})\\.?`, cs: true, read:(m, c) => upcoming(wd.short[m[1].toLowerCase()], c.today) },
  ]
}

const cache = {}
function compiled(lang) {
  if (!cache[lang]) {
    cache[lang] = atoms(lang).map((a) => ({
      ...a,
      // Wortgrenze: davor Textanfang oder Leerraum, danach Textende
      end: new RegExp(`(?:^|\\s)(?:${a.re})\\s*[.,;!]?$`, a.cs ? 'u' : 'iu'),
      start: new RegExp(`^(?:${a.re})(?=\\s|$)`, a.cs ? 'u' : 'iu'),
    }))
  }
  return cache[lang]
}

/**
 * Text einer Aufgabe zerlegen. Gibt immer ein Objekt zurück; found=false heißt: nichts
 * erkannt, name = unveränderter Text.
 * opts: { lang: 'de'|'en'|'fr', now: Date }
 */
export function parseTaskInput(text, { lang = 'de', now = new Date() } = {}) {
  const original = String(text ?? '')
  const none = { found: false, name: original.trim(), dueDate: null, dueTime: null, recurrence: null }
  const language = WEEKDAYS[lang] ? lang : 'de'
  const today = localDay(now)
  const ctx = { today }
  const found = {}
  let rest = original.trim()

  const take = (fromEnd) => {
    for (const a of compiled(language)) {
      if (found[a.kind] !== undefined || (a.kind === 'weekday' && (found.date || found.relative))) continue
      if ((a.kind === 'date' || a.kind === 'relative') && (found.date || found.relative || found.weekday)) continue
      if (!fromEnd && !a.startOk) continue
      const m = (fromEnd ? a.end : a.start).exec(rest)
      if (!m) continue
      const value = a.read(m, ctx)
      if (value === null || value === undefined) continue
      found[a.kind] = value
      rest = fromEnd ? rest.slice(0, m.index).trim() : rest.slice(m[0].length).trim()
      return true
    }
    return false
  }

  while (rest && take(true)) { /* vom Ende her abtragen */ }
  while (rest && take(false)) { /* dann vom Anfang */ }

  const name = rest.replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '').trim()
  if (!Object.keys(found).length || !name) return none

  const recurrence = found.recurrence ?? null
  const dueTime = found.time ?? null
  let dueDate = found.date ?? found.relative ?? found.weekday ?? null
  const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`

  if (!dueDate && recurrence) {
    dueDate = firstOccurrence(recurrence, today)
    // Täglich 7 Uhr, aber es ist schon 10: erst morgen
    if (dueDate === today && dueTime && dueTime <= nowTime) dueDate = nextOccurrence(recurrence, today, today)
  }
  if (!dueDate && dueTime) dueDate = dueTime > nowTime ? today : addDays(today, 1)

  return { found: true, name, dueDate, dueTime, recurrence }
}
