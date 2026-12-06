// Vorschläge aus dem Verlauf der Gruppe über dem Eingabefeld der Einkaufsliste.
// Erscheinen nur bei leerem, fokussiertem Feld und ab ~5 bekannten Artikeln.
export default function HistoryChips({ suggestions, onPick }) {
  if (!suggestions.length) return null
  return (
    <div className="px-4 pb-2 -mt-1 bg-white border-b border-gray-100 flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
      {suggestions.map((s) => (
        <button
          key={s.name}
          onMouseDown={(e) => { e.preventDefault(); onPick(s) }}
          className="shrink-0 text-sm px-3 py-1 rounded-full border transition-colors hover:bg-blue-50"
          style={{ color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
        >
          {s.name}
        </button>
      ))}
    </div>
  )
}

const KEY = 'merkio.historySuggestions'
export function historySuggestionsEnabled() {
  return localStorage.getItem(KEY) !== '0'
}
export function setHistorySuggestionsEnabled(on) {
  localStorage.setItem(KEY, on ? '1' : '0')
}
