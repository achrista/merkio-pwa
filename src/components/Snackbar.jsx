import { useEffect } from 'react'

const YELLOW = '#FFF000'

// Kurzer Hinweis unten mit optionaler Aktion ("Rückgängig"). Verschwindet nach 6 s.
// message: { text, action?: { label, run } } | null
export default function Snackbar({ message, onClose }) {
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(onClose, 6000)
    return () => clearTimeout(timer)
  }, [message, onClose])

  if (!message) return null
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
      <div className="pointer-events-auto bg-gray-900 text-white text-sm rounded-xl shadow-lg px-4 py-3 flex items-center gap-3" role="status">
        <span className="flex-1">{message.text}</span>
        {message.action && (
          <button
            onClick={() => { message.action.run(); onClose() }}
            className="font-semibold shrink-0"
            style={{ color: YELLOW }}
          >
            {message.action.label}
          </button>
        )}
      </div>
    </div>
  )
}
