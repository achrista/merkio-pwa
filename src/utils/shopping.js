// Einkauf (v1.0.22): Preise und Summe, Teilen als Text, Druckansicht, Kennung beim Anlegen.

/** Währung aus der Sprache: Englisch = Pfund, sonst Euro. */
export function currencyFor(lang) {
  return String(lang || 'de').slice(0, 2) === 'en' ? 'GBP' : 'EUR'
}

export function formatPrice(cents, lang) {
  if (cents == null) return ''
  const locale = String(lang || 'de').slice(0, 2) === 'en' ? 'en-GB' : String(lang || 'de').slice(0, 2)
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currencyFor(lang) }).format(cents / 100)
}

/** "2,49", "2.49", "2,49 €", "€2" → Cent; leer → null; Unsinn → undefined */
export function parsePrice(text) {
  const raw = String(text ?? '').replace(/[€£\s]/g, '')
  if (!raw) return null
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(raw)) return undefined
  return Math.round(Number(raw.replace(',', '.')) * 100)
}

/** Cent → Text fürs Eingabefeld ("2,49" bzw. "2.49") */
export function priceInput(cents, lang) {
  if (cents == null) return ''
  const s = (cents / 100).toFixed(2)
  return String(lang || 'de').slice(0, 2) === 'en' ? s : s.replace('.', ',')
}

/**
 * Preis eines Eintrags: je Packung. Ist die Menge eine reine Stückzahl ("3"), wird
 * multipliziert; bei Gewichten und Mengen mit Einheit ("500 g") nicht – sonst entstehen
 * falsche Summen.
 */
export function itemTotalCents(item) {
  if (item?.priceCents == null) return 0
  const q = String(item.quantity ?? '').trim()
  const count = !item.unit && /^\d{1,3}$/.test(q) ? Number(q) : 1
  return item.priceCents * Math.max(count, 1)
}

/** Summe der offenen Einträge; null, solange keiner einen Preis hat. */
export function openTotalCents(items) {
  const open = (items ?? []).filter((i) => !i.checked)
  if (!open.some((i) => i.priceCents != null)) return null
  return open.reduce((sum, i) => sum + itemTotalCents(i), 0)
}

/** Eindeutige Kennung für eine Anlage (Server erkennt Wiederholungen daran). */
export function newClientId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

/** Zeile eines Eintrags für Text und Druck: "Joghurt – 500 g (laktosefrei)" */
export function itemLine(item, { extra } = {}) {
  const qty = [item.quantity, item.unit].filter(Boolean).join(' ')
  let line = item.name
  if (qty) line += ` – ${qty}`
  const bits = [item.content && typeof item.content === 'string' && !item.content.startsWith('{') ? item.content : null, extra]
    .filter(Boolean)
  if (bits.length) line += ` (${bits.join(', ')})`
  return line
}

/**
 * Liste als Text zum Teilen. `sections` = [{ label?, items }] in der Reihenfolge der Ansicht,
 * nur offene Einträge.
 */
export function shareText(title, sections, { lineOf = itemLine } = {}) {
  const lines = [title]
  for (const s of sections) {
    if (!s.items.length) continue
    if (s.label) lines.push(s.label)
    for (const item of s.items) lines.push(`☐ ${lineOf(item)}`)
  }
  return lines.join('\n')
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Druckansicht: eine Spalte, große Schrift, Ankreuzkästchen. */
export function printHtml(title, sections, { lineOf = itemLine, lang = 'de' } = {}) {
  const body = sections
    .filter((s) => s.items.length)
    .map((s) => `${s.label ? `<h2>${esc(s.label)}</h2>` : ''}<ul>${s.items.map((i) => `<li><span class="box"></span>${esc(lineOf(i))}</li>`).join('')}</ul>`)
    .join('')
  return `<!DOCTYPE html><html lang="${esc(lang)}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; font-size: 18px; margin: 24px; color: #000; }
  h1 { font-size: 26px; margin: 0 0 12px; }
  h2 { font-size: 18px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .04em; color: #333; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; align-items: center; gap: 12px; padding: 6px 0; border-bottom: 1px solid #ddd; break-inside: avoid; }
  .box { width: 18px; height: 18px; border: 2px solid #000; border-radius: 3px; flex: none; }
</style></head><body><h1>${esc(title)}</h1>${body}</body></html>`
}

/** Datum für die Überschrift: "Einkauf (12. Dez.)" */
export function titleWithDate(name, lang, date = new Date()) {
  const d = date.toLocaleDateString(lang, { day: 'numeric', month: 'short' })
  return `${name} (${d})`
}
