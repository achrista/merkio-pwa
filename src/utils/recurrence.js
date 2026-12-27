// Wiederkehrende To-dos: kleine RRULE-Teilmenge und Berechnung des naechsten Termins.
//
// Format (Spalte list_items.recurrence), Teile durch ";" getrennt, Reihenfolge egal:
//   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY   (Pflicht)
//   INTERVAL=n                         (1..365, Standard 1)
//   BYDAY=MO,TU,WE,TH,FR,SA,SU         (nur WEEKLY)
//   BYMONTHDAY=d                       (1..31, nur MONTHLY; fehlt er, gilt der Tag der Faelligkeit)
//
// Daten sind Kalendertage "YYYY-MM-DD" ohne Uhrzeit und ohne Zeitzone.
// Kopie von merkio/backend/src/utils/recurrence.js (dort ist der Server maßgeblich);
// hier nur für die sofortige Anzeige. Beide prüfen testdata/recurrence.json.

const FREQS = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const MAX_STEPS = 5000;

/** Regel-String -> Objekt, oder null bei ungueltiger Regel. */
export function parseRule(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 100) return null;
  const parts = {};
  for (const raw of text.trim().toUpperCase().split(';')) {
    if (!raw) continue;
    const [key, value, extra] = raw.split('=');
    if (!key || value === undefined || extra !== undefined || key in parts) return null;
    parts[key] = value;
  }
  const freq = parts.FREQ;
  if (!FREQS.includes(freq)) return null;

  let interval = 1;
  if (parts.INTERVAL !== undefined) {
    if (!/^\d{1,3}$/.test(parts.INTERVAL)) return null;
    interval = Number(parts.INTERVAL);
    if (interval < 1 || interval > 365) return null;
  }

  let byDay = null;
  if (parts.BYDAY !== undefined) {
    if (freq !== 'WEEKLY') return null;
    const list = parts.BYDAY.split(',');
    if (!list.length || list.some((d) => !DAYS.includes(d))) return null;
    byDay = DAYS.filter((d) => list.includes(d)); // sortiert, ohne Doppelte
  }

  let byMonthDay = null;
  if (parts.BYMONTHDAY !== undefined) {
    if (freq !== 'MONTHLY' || !/^\d{1,2}$/.test(parts.BYMONTHDAY)) return null;
    byMonthDay = Number(parts.BYMONTHDAY);
    if (byMonthDay < 1 || byMonthDay > 31) return null;
  }

  const allowed = new Set(['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY']);
  if (Object.keys(parts).some((k) => !allowed.has(k))) return null;

  return { freq, interval, byDay, byMonthDay };
}

/** Objekt -> kanonischer String (feste Reihenfolge, INTERVAL=1 entfaellt). */
export function formatRule(rule) {
  const out = [`FREQ=${rule.freq}`];
  if (rule.interval && rule.interval !== 1) out.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay && rule.byDay.length) out.push(`BYDAY=${rule.byDay.join(',')}`);
  if (rule.byMonthDay) out.push(`BYMONTHDAY=${rule.byMonthDay}`);
  return out.join(';');
}

/**
 * Regel fuer die Ablage: geprueft und kanonisch. Monatlich ohne BYMONTHDAY bekommt den
 * Tag der Faelligkeit fest eingetragen - sonst wuerde ein "31." nach dem Februar fuer
 * immer zum "28.". Gibt null zurueck, wenn die Regel ungueltig ist.
 */
export function normalizeRule(text, dueDate) {
  const rule = parseRule(text);
  if (!rule) return null;
  if (rule.freq === 'MONTHLY' && !rule.byMonthDay && isDate(dueDate)) {
    rule.byMonthDay = Number(dueDate.slice(8, 10));
  }
  return formatRule(rule);
}

// ── Kalender-Rechnung (UTC-Mitternacht als neutraler Tag) ─────────────────────

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = toDate(s);
  return formatDate(d) === s;
}

function toDate(s) {
  return new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))));
}

function formatDate(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  return new Date(d.getTime() + n * 86400000);
}

function daysInMonth(year, month0) {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

// Montag = 0 ... Sonntag = 6
function weekday(d) {
  return (d.getUTCDay() + 6) % 7;
}

function monthDate(year, month0, day) {
  // Jahr/Monat normalisieren, Tag auf das Monatsende begrenzen (31. -> 30./28.)
  const y = year + Math.floor(month0 / 12);
  const m = ((month0 % 12) + 12) % 12;
  return new Date(Date.UTC(y, m, Math.min(day, daysInMonth(y, m))));
}

// Ein Schritt der Regel ab dem Termin `from` (Date), strikt danach.
function step(rule, from) {
  switch (rule.freq) {
    case 'DAILY':
      return addDays(from, rule.interval);
    case 'WEEKLY': {
      if (!rule.byDay) return addDays(from, 7 * rule.interval);
      const days = rule.byDay.map((d) => DAYS.indexOf(d));
      const wd = weekday(from);
      const later = days.find((d) => d > wd);
      if (later !== undefined) return addDays(from, later - wd);
      // Naechste Woche im Intervall: Montag dieser Woche + 7*interval + erster Tag
      const monday = addDays(from, -wd);
      return addDays(monday, 7 * rule.interval + days[0]);
    }
    case 'MONTHLY': {
      const day = rule.byMonthDay || from.getUTCDate();
      return monthDate(from.getUTCFullYear(), from.getUTCMonth() + rule.interval, day);
    }
    case 'YEARLY':
    default:
      return monthDate(from.getUTCFullYear() + rule.interval, from.getUTCMonth(), from.getUTCDate());
  }
}

/** Erster passender Tag ab `today` (einschliesslich) - fuer eine Regel ohne Faelligkeit. */
export function firstOccurrence(text, today) {
  const rule = parseRule(text);
  if (!rule || !isDate(today)) return null;
  const t = toDate(today);
  if (rule.freq === 'WEEKLY' && rule.byDay) {
    const days = rule.byDay.map((d) => DAYS.indexOf(d));
    for (let i = 0; i < 7; i++) {
      if (days.includes(weekday(addDays(t, i)))) return formatDate(addDays(t, i));
    }
  }
  if (rule.freq === 'MONTHLY' && rule.byMonthDay) {
    const thisMonth = monthDate(t.getUTCFullYear(), t.getUTCMonth(), rule.byMonthDay);
    if (thisMonth >= t) return formatDate(thisMonth);
    return formatDate(monthDate(t.getUTCFullYear(), t.getUTCMonth() + 1, rule.byMonthDay));
  }
  return today;
}

/**
 * Naechster Termin beim Abhaken: der erste Termin nach `dueDate`. Liegt er vor `today`
 * (Aufgabe war lange ueberfaellig), wird bis zum ersten Termin ab heute weitergezaehlt -
 * es stauen sich keine Termine auf.
 * `anchor` ist der urspruengliche Termin einer umgeplanten Aufgabe: Gezaehlt wird von dort,
 * damit einmaliges Verschieben den Rhythmus nicht aendert.
 */
export function nextOccurrence(text, dueDate, today, anchor = null) {
  const rule = parseRule(text);
  if (!rule || !isDate(dueDate) || !isDate(today)) return null;
  const t = toDate(today);
  const due = toDate(dueDate);
  let d = step(rule, isDate(anchor) ? toDate(anchor) : due);
  for (let i = 0; (d < t || d <= due) && i < MAX_STEPS; i++) d = step(rule, d);
  return formatDate(d);
}

