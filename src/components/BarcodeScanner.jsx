import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X, Keyboard } from 'lucide-react'
import { getDetector, scanFeedback } from '../utils/barcode'

const BLUE = '#0050AA'
const YELLOW = '#FFF000'
const SAME_CODE_PAUSE_MS = 2000

/**
 * Vollbild-Scanner mit Serienscan: Die Kamera bleibt offen, jeder Treffer ruft
 * onCode(code, mode) auf. Das Ergebnis ({ text, ok, action? }) erscheint kurz
 * als Rückmeldung. Derselbe Code zählt erst nach 2 s wieder.
 * paused: solange der Aufrufer eine Rückfrage zeigt (z. B. Name für unbekannten Code).
 */
export default function BarcodeScanner({ modes, mode, onModeChange, onCode, paused, onClose, extra }) {
  const { t } = useTranslation()
  const videoRef = useRef(null)
  const last = useRef({ code: null, at: 0 })
  const busy = useRef(false)
  const pausedRef = useRef(paused)
  const modeRef = useRef(mode)
  const onCodeRef = useRef(onCode)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [manual, setManual] = useState(false)
  const [manualCode, setManualCode] = useState('')

  pausedRef.current = paused
  modeRef.current = mode
  onCodeRef.current = onCode

  async function handle(code) {
    busy.current = true
    try {
      const result = await onCodeRef.current(code, modeRef.current)
      if (result) {
        scanFeedback(result.ok !== false)
        setFeedback(result)
      }
    } catch (err) {
      console.error('scan failed', err)
      scanFeedback(false)
      setFeedback({ text: t('scan.failed'), ok: false })
    } finally {
      busy.current = false
    }
  }

  useEffect(() => {
    if (!feedback || feedback.action) return
    const timer = setTimeout(() => setFeedback(null), 2500)
    return () => clearTimeout(timer)
  }, [feedback])

  useEffect(() => {
    let stream = null
    let timer = null
    let stopped = false
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError(t('scan.no_camera')); setManual(true); return }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (stopped) return
        const video = videoRef.current
        video.srcObject = stream
        await video.play()
        const detector = await getDetector()
        const tick = async () => {
          if (stopped) return
          if (!pausedRef.current && !busy.current && video.readyState >= 2) {
            try {
              const codes = await detector.detect(video)
              const code = codes[0]?.rawValue?.trim()
              const now = Date.now()
              if (code && (code !== last.current.code || now - last.current.at > SAME_CODE_PAUSE_MS)) {
                last.current = { code, at: now }
                await handle(code)
              } else if (code) {
                last.current.at = now // Code noch im Bild: Sperre verlängern
              }
            } catch { /* einzelnes Bild nicht lesbar */ }
          }
          timer = setTimeout(tick, 150)
        }
        tick()
      } catch (err) {
        console.warn('camera failed', err)
        setError(err?.name === 'NotAllowedError' ? t('scan.camera_denied') : t('scan.no_camera'))
        setManual(true)
      }
    })()
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function submitManual(e) {
    e.preventDefault()
    const code = manualCode.trim()
    if (!code || busy.current) return
    setManualCode('')
    handle(code)
  }

  return (
    <div className="fixed inset-0 z-[55] bg-black flex flex-col">
      <div className="flex items-center gap-2 px-3 py-2 text-white">
        <button onClick={onClose} aria-label={t('common.close')} className="p-1"><X size={24} /></button>
        <span className="font-semibold flex-1">{t('scan.title')}</span>
        <button onClick={() => setManual((v) => !v)} aria-label={t('scan.enter_code')} className="p-1"><Keyboard size={22} /></button>
      </div>

      {modes?.length > 1 && (
        <div className="flex justify-center gap-2 pb-2">
          {modes.map(([value, label]) => (
            <button
              key={value}
              onClick={() => onModeChange(value)}
              className="px-4 py-1.5 rounded-full text-sm font-semibold border"
              style={mode === value ? { backgroundColor: YELLOW, color: BLUE, borderColor: YELLOW } : { color: 'white', borderColor: 'rgba(255,255,255,.5)' }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {extra && <div className="flex justify-center pb-2 text-xs text-white">{extra}</div>}

      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        {!error && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-3/4 max-w-sm aspect-[3/2] border-2 border-white/80 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,.35)]" />
          </div>
        )}
        {error && <div className="absolute inset-x-4 top-8 text-center text-white text-sm">{error}</div>}
        {paused && <div className="absolute inset-0 bg-black/40" />}

        {feedback && (
          <div className={`absolute left-4 right-4 bottom-6 rounded-xl px-4 py-3 text-sm shadow-lg flex items-center gap-3 ${feedback.ok === false ? 'bg-red-600 text-white' : 'bg-white text-gray-900'}`}>
            <span className="flex-1">{feedback.text}</span>
            {feedback.action && (
              <button
                onClick={() => { const a = feedback.action; setFeedback(null); a.run() }}
                className="px-3 py-1.5 rounded-lg text-sm font-semibold text-white shrink-0"
                style={{ backgroundColor: BLUE }}
              >
                {feedback.action.label}
              </button>
            )}
            {feedback.action && (
              <button onClick={() => setFeedback(null)} aria-label={t('common.close')} className="text-gray-400 shrink-0"><X size={18} /></button>
            )}
          </div>
        )}
      </div>

      {manual && (
        <form onSubmit={submitManual} className="flex gap-2 p-3 bg-black">
          <input
            autoFocus
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            inputMode="numeric"
            placeholder={t('scan.enter_code')}
            className="flex-1 rounded-lg px-3 py-2 text-sm bg-white text-gray-900"
          />
          <button type="submit" className="px-4 rounded-lg text-sm font-semibold" style={{ backgroundColor: YELLOW, color: BLUE }}>OK</button>
        </form>
      )}
    </div>
  )
}
