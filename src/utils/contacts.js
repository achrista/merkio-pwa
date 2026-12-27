// Telefonnummern, E-Mail-Adressen und Links in Name und Notiz eines To-dos.
// Gleiche Regeln wie Contacts.kt (Android), gemeinsame Faelle in testdata/contacts.json.
// Lieber eine Nummer uebersehen als ein Datum anrufen. Ohne Lookbehind: aeltere Safari
// wuerden sonst die ganze App nicht laden.

const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+/gi
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi

// Sieht aus wie eine Nummer, ist aber keine
const NOT_PHONE = [
  /[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?/g, // IBAN
  /\d{4}-\d{2}-\d{2}/g,
  /\d{1,2}:\d{2}/g,
]
const DATES = [
  /(^|[^\d.])(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})?)(?!\d|\.\d)/g,
  /(^|[^\d/])(\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2}))(?![\d/])/g,
  /(^|[^\d-])(\d{1,2}-\d{1,2}-\d{4})(?![\d-])/g,
  /(^|[^\d ])( ?\d{1,2} \d{1,2} (?:19|20)\d{2})(?! ?\d)/g,
]
const PHONE = /(?:\+|\(0|0)\d*(?:[ ./()–-]{1,3}\d+)*/g
const TIME_RANGE = /^(?:[01]\d|2[0-3])[0-5]\d ?[-–] ?(?:[01]\d|2[0-3])[0-5]\d$/
const MONEY = /^(?:,\d|\s?(?:€|\$|£|%|EUR|CHF))/

const MIN_DIGITS = 7
const MAX_DIGITS = 15
const digitsOf = (s) => s.replace(/\D/g, '')

// Ausgeblendetes wird zu Zeilenumbruechen: gleiche Laenge, und nichts reicht darueber hinweg
const blank = (s) => '\n'.repeat(s.length)

function trimLink(raw) {
  let s = raw
  for (;;) {
    const last = s.slice(-1)
    const unbalanced = last === ')' && s.split(')').length > s.split('(').length
    if (/[.,;:!?'“”»\]}*]/.test(last) || unbalanced) s = s.slice(0, -1)
    else return s
  }
}

// Zerlegt einen Fund in einzelne Nummern: "030 1234567 / 0171 2345678" sind zwei.
function splitPhones(raw) {
  const groups = [...raw.matchAll(/[+(]*\d+/g)]
  const total = digitsOf(raw).length
  if (total > MAX_DIGITS) {
    for (let i = 1; i < groups.length; i++) {
      const g = groups[i]
      if (digitsOf(raw.slice(0, g.index)).length >= MIN_DIGITS && /^(?:\+|\(?0\d\d)/.test(g[0])) {
        return [
          { start: 0, text: raw.slice(0, g.index) },
          ...splitPhones(raw.slice(g.index)).map((p) => ({ ...p, start: p.start + g.index })),
        ]
      }
    }
  }
  // "0800 1234567 2 Karten": die einzelne Ziffer am Ende gehoert nicht zur Nummer
  const tail = raw.match(/ \d$/)
  if (tail && total - 1 >= MIN_DIGITS + 2) return [{ start: 0, text: raw.slice(0, -2) }]
  return [{ start: 0, text: raw }]
}

function phoneHref(text) {
  const plus = text.startsWith('+')
  const digits = digitsOf(plus ? text.replace(/\(0\)/, '') : text)
  if (digits.length < MIN_DIGITS || digits.length > MAX_DIGITS) return null
  if (plus ? !/^[1-9]/.test(digits) : !/^0{1,2}[1-9]/.test(digits)) return null
  if (TIME_RANGE.test(text)) return null
  return `tel:${plus ? '+' : ''}${digits}`
}

/** Treffer in Textreihenfolge: [{ type: 'phone'|'email'|'link', value, href }]. */
export function findContacts(input) {
  let text = input || ''
  const found = []
  const add = (type, value, href, at) => found.push({ type, value, href, at })

  text = text.replace(LINK, (raw, at) => {
    const value = trimLink(raw)
    const href = /^www\./i.test(value) ? `https://${value}` : value
    if (/^https?:\/\/[^/?#]*[A-Z0-9]/i.test(href)) add('link', value, href, at)
    return blank(raw)
  })
  text = text.replace(EMAIL, (raw, at) => { add('email', raw, `mailto:${raw}`, at); return blank(raw) })
  for (const re of NOT_PHONE) text = text.replace(re, blank)
  for (const re of DATES) text = text.replace(re, (m, before, date) => before + blank(date))

  for (const m of text.matchAll(PHONE)) {
    const before = text.slice(0, m.index)
    if (/[A-Za-zÀ-ž\d]$|\d[./,-]$/.test(before)) continue
    const after = text.slice(m.index + m[0].length)
    if (/^[A-Za-zÀ-ž]/.test(after) || MONEY.test(after)) continue
    for (const part of splitPhones(m[0])) {
      const value = part.text.replace(/[^\d]+$/, '')
      const href = phoneHref(value)
      if (href) add('phone', value, href, m.index + part.start)
    }
  }

  const seen = new Set()
  return found
    .sort((a, b) => a.at - b.at)
    .filter((c) => !seen.has(c.href) && seen.add(c.href))
    .map(({ type, value, href }) => ({ type, value, href }))
}
