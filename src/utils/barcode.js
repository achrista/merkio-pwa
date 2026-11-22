import api from '../api/client'

export const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code', 'code_128']

let detectorPromise = null

/**
 * BarcodeDetector des Browsers, wo es ihn gibt (Chrome auf Android, macOS);
 * sonst die WebAssembly-Fassung aus zxing-wasm (iPhone, Firefox, Windows).
 * Die .wasm-Datei liefert die Web-App selbst aus – kein Nachladen von einem CDN.
 */
export function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      if ('BarcodeDetector' in window) {
        try {
          const supported = await window.BarcodeDetector.getSupportedFormats()
          const formats = SCAN_FORMATS.filter((f) => supported.includes(f))
          if (formats.includes('ean_13')) return new window.BarcodeDetector({ formats })
        } catch { /* weiter mit WebAssembly */ }
      }
      const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
        import('barcode-detector/ponyfill'),
        import('zxing-wasm/reader/zxing_reader.wasm?url'),
      ])
      prepareZXingModule({
        overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
      })
      return new BarcodeDetector({ formats: SCAN_FORMATS })
    })().catch((err) => { detectorPromise = null; throw err })
  }
  return detectorPromise
}

/** { found: true, name, iconKey, source } oder { found: false }. Wirft bei Netzfehlern. */
export async function lookupBarcode(groupId, code) {
  try {
    const r = await api.get(`/groups/${groupId}/barcodes/${encodeURIComponent(code)}`)
    return r.data
  } catch (err) {
    if (err.response?.status === 404) return { found: false, code }
    throw err
  }
}

export async function saveBarcodeName(groupId, code, name, iconKey) {
  await api.put(`/groups/${groupId}/barcodes/${encodeURIComponent(code)}`, { name, ...(iconKey ? { iconKey } : {}) })
}

let audioCtx = null
/** Kurzer Piepton + Vibration als Rückmeldung für einen erkannten Code. */
export function scanFeedback(ok = true) {
  try { navigator.vibrate?.(ok ? 60 : [40, 60, 40]) } catch { /* egal */ }
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.frequency.value = ok ? 1250 : 440
    gain.gain.value = 0.08
    osc.connect(gain).connect(audioCtx.destination)
    osc.start()
    osc.stop(audioCtx.currentTime + (ok ? 0.08 : 0.2))
  } catch { /* kein Ton möglich */ }
}
