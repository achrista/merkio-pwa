import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Mic } from 'lucide-react'
import { isSpeechSupported, listen } from '../utils/speech'

// Mikrofon im Eingabefeld - nur, wenn der Browser Sprache kann. hidden blendet es aus
// (Feld nicht leer), aber nie mitten in der Aufnahme: die Zwischenstände füllen ja das Feld.
// onPartial(text) zeigt Zwischenstände im Feld, onFinal(text) bekommt das Ergebnis.
export default function MicButton({ onPartial, onFinal, onError, hidden = false }) {
  const { t, i18n } = useTranslation()
  const [active, setActive] = useState(false)
  const stopRef = useRef(null)

  useEffect(() => () => stopRef.current?.(), [])

  if (!isSpeechSupported() || (hidden && !active)) return null

  function toggle() {
    if (active) { stopRef.current?.(); return }
    setActive(true)
    stopRef.current = listen({
      lang: (i18n.language || 'de').slice(0, 2),
      onText: (text) => onPartial?.(text),
      onEnd: (text) => {
        setActive(false)
        stopRef.current = null
        if (text) onFinal(text)
        else onPartial?.('')
      },
      onError: (code) => {
        setActive(false)
        if (code === 'not-allowed' || code === 'service-not-allowed') onError?.(t('todo.mic_denied'))
      },
    })
  }

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={toggle}
      title={active ? t('todo.mic_listening') : t('todo.mic')}
      aria-label={active ? t('todo.mic_listening') : t('todo.mic')}
      className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full transition-colors ${active ? 'text-white animate-pulse' : 'text-gray-400 hover:text-blue-700'}`}
      style={active ? { backgroundColor: '#0050AA' } : undefined}
    >
      <Mic size={16} />
    </button>
  )
}
