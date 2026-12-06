// Spracheingabe: Web Speech API (Chrome, Edge, Safari) und Zerlegung des gesprochenen
// Texts in Einträge. Ohne Browser-Unterstützung wird das Mikrofon gar nicht gezeigt.

import api from '../api/client'

const MAX_ITEMS = 30
const SPEECH_LANG = { de: 'de-DE', en: 'en-GB', fr: 'fr-FR' }

function Recognition() {
  return typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : undefined
}

export function isSpeechSupported() {
  return !!Recognition()
}

/**
 * Zuhören, bis eine Pause kommt. onText(text, final) liefert den erkannten Text laufend.
 * Gibt eine Funktion zum vorzeitigen Beenden zurück.
 */
export function listen({ lang = 'de', onText, onEnd, onError }) {
  const Rec = Recognition()
  if (!Rec) { onError?.('unsupported'); return () => {} }
  const rec = new Rec()
  rec.lang = SPEECH_LANG[lang] || 'de-DE'
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1
  let finalText = ''
  rec.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (r.isFinal) finalText += r[0].transcript
      else interim += r[0].transcript
    }
    onText?.((finalText + interim).trim(), !interim)
  }
  rec.onerror = (e) => onError?.(e.error)
  rec.onend = () => onEnd?.(finalText.trim())
  rec.start()
  return () => { try { rec.stop() } catch { /* schon beendet */ } }
}

/** Gesprochenen Text in Einträge zerlegen: Server (versteht mehr), sonst lokal. */
export async function parseSpokenItems(text) {
  try {
    const res = await api.post('/ai/parse-items', { text }, { timeout: 6000 })
    if (Array.isArray(res.data?.items) && res.data.items.length) return res.data.items
  } catch { /* offline oder Fehler: lokal zerlegen */ }
  return splitLocally(text)
}

const NUMBER_WORDS = {
  ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12,
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, dozen: 12,
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12,
};

// Bekannte Einheiten (klein geschrieben) -> Schreibweise im Eintrag
const UNITS = {
  g: 'g', gramm: 'g', gram: 'g', grams: 'g', grammes: 'g', gramme: 'g',
  kg: 'kg', kilo: 'kg', kilogramm: 'kg', kilos: 'kg',
  l: 'l', liter: 'l', litre: 'l', litres: 'l', liters: 'l',
  ml: 'ml', milliliter: 'ml',
  stück: 'Stk', stk: 'Stk', stueck: 'Stk', pieces: 'Stk', piece: 'Stk', pièces: 'Stk',
  packung: 'Pkg', packungen: 'Pkg', pack: 'Pkg', packs: 'Pkg', päckchen: 'Pkg', paquet: 'Pkg', paquets: 'Pkg',
  flasche: 'Fl', flaschen: 'Fl', bottle: 'Fl', bottles: 'Fl', bouteille: 'Fl', bouteilles: 'Fl',
  dose: 'Dose', dosen: 'Dose', can: 'Dose', cans: 'Dose', boîte: 'Dose', boîtes: 'Dose',
  becher: 'Becher', glas: 'Glas', gläser: 'Glas', jar: 'Glas', jars: 'Glas',
  bund: 'Bund', kiste: 'Kiste', kisten: 'Kiste', beutel: 'Beutel', tüte: 'Beutel', tüten: 'Beutel',
};

const SEPARATORS = /\s*(?:,|;|\n|\s+und\s+|\s+sowie\s+|\s+and\s+|\s+et\s+|\s+plus\s+)\s*/i;

function readNumber(word) {
  const w = word.toLocaleLowerCase();
  if (/^\d+([.,]\d+)?$/.test(w)) return w.replace(',', '.');
  if (w === 'six') return '6'; // EN und FR
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, w)) return String(NUMBER_WORDS[w]);
  return null;
}

/** Einfache Zerlegung ohne Server (Kopie von merkio/backend/src/ai/parseItems.js): Trenner + Menge/Einheit am Anfang jedes Teils. */
export function splitLocally(text) {
  return String(text || '')
    .split(SEPARATORS)
    .map((part) => part.trim().replace(/[.!?]+$/, ''))
    .filter(Boolean)
    .slice(0, MAX_ITEMS)
    .map((part) => {
      const words = part.split(/\s+/);
      let quantity = null;
      let unit = null;
      if (words.length > 1) {
        const n = readNumber(words[0]);
        if (n !== null) {
          quantity = n;
          words.shift();
          const u = words.length > 1 ? UNITS[words[0].toLocaleLowerCase()] : undefined;
          if (u) {
            unit = u;
            words.shift();
          }
        }
      }
      // "bottles of wine", "du pain", "de la farine": Bindewort/Teilungsartikel weglassen
      const name = words.join(' ').replace(/^(?:de l'|(?:of|du|des|de la|de)\s+|d')/i, '');
      // "ein Brot" -> Menge 1 ist ueberfluessig
      if (quantity === '1' && !unit) quantity = null;
      return { name: name.slice(0, 255), quantity, unit };
    })
    .filter((item) => item.name);
}

