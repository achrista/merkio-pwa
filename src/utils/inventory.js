// Vorrat (Listentyp "inventory"). Gleiche Regeln wie das Backend (utils/amount.js)
// und die Android-App (InventoryLogic.kt) – bei Änderungen alle drei anpassen.

// Zahl aus einer Mengenangabe; leer/null → 0, nicht als Zahl lesbar → null.
export function parseAmount(value) {
  if (value === null || value === undefined) return 0
  const s = String(value).trim()
  if (s === '') return 0
  if (!/^\d+([.,]\d+)?$/.test(s)) return null
  return Number(s.replace(',', '.'))
}

export function formatAmount(n, previous) {
  const text = String(Math.round(n * 1000) / 1000)
  return previous && String(previous).includes(',') ? text.replace('.', ',') : text
}

// Nicht vorrätig = Bestand ausdrücklich 0. Ohne Mengenangabe gilt ein Artikel
// als vorhanden (z. B. "Zelt" im Vereinsmaterial).
export function isOutOfStock(item) {
  if (item.quantity === null || item.quantity === undefined || String(item.quantity).trim() === '') return false
  return parseAmount(item.quantity) === 0
}

// Unter Mindestbestand (nur wenn beides als Zahl lesbar ist und ein Mindestbestand gesetzt ist).
export function isBelowMin(item) {
  if (!item.minQuantity || String(item.minQuantity).trim() === '') return false
  const min = parseAmount(item.minQuantity)
  const qty = parseAmount(item.quantity)
  return min !== null && qty !== null && qty < min
}

export const EXPIRY_SOON_DAYS = 7

// MHD-Ampel: 'expired' | 'soon' | null. dueDate ist "YYYY-MM-DD" (lokales Datum).
export function expiryStatus(dueDate, today = new Date()) {
  if (!dueDate) return null
  const [y, m, d] = String(dueDate).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null
  const due = new Date(y, m - 1, d)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.round((due - start) / 86400000)
  if (days < 0) return 'expired'
  if (days <= EXPIRY_SOON_DAYS) return 'soon'
  return null
}

// Alphabetisch nach Name (ohne Groß-/Kleinschreibung, Umlaute korrekt).
export function compareByName(a, b) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id - b.id
}
