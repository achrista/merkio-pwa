// Import aus Microsoft To Do: Anmeldung bei Microsoft (OAuth mit PKCE im Popup, ohne
// Zusatzbibliothek), Abruf über Microsoft Graph und Umsetzung in Merkio-Aufgaben.
//
// Der Zugriffstoken bleibt im Speicher dieses Fensters und geht nie an das Merkio-
// Backend; dorthin gehen nur die umgesetzten Aufgaben (POST /groups/:id/import/todo).

import { normalizeRule } from './recurrence'

export const MS_CLIENT_ID = import.meta.env.VITE_MS_CLIENT_ID || ''
const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0'
const GRAPH = 'https://graph.microsoft.com/v1.0'
const SCOPE = 'Tasks.Read'

export const MAX_LISTS = 50
export const MAX_ITEMS = 500

export function isMsImportAvailable() {
  return !!MS_CLIENT_ID
}

// ── Anmeldung ───────────────────────────────────────────────────────────────

function base64url(bytes) {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomString(n = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(n)))
}

/** Popup zur Microsoft-Anmeldung; liefert den Zugriffstoken (nur Aufgaben lesen). */
export async function signInMicrosoft() {
  const redirectUri = `${location.origin}/ms-redirect.html`
  const verifier = randomString(48)
  const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const state = randomString(16)
  const url = `${AUTHORITY}/authorize?` + new URLSearchParams({
    client_id: MS_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })

  const popup = window.open(url, 'merkio-ms', 'width=520,height=680')
  if (!popup) throw new Error('popup_blocked')

  const code = await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (popup.closed) { cleanup(); reject(new Error('cancelled')) }
    }, 500)
    function onMessage(e) {
      if (e.origin !== location.origin || e.data?.type !== 'merkio-ms-auth') return
      cleanup()
      if (e.data.error || !e.data.code) reject(new Error(e.data.error || 'cancelled'))
      else if (e.data.state !== state) reject(new Error('state_mismatch'))
      else resolve(e.data.code)
    }
    function cleanup() {
      clearInterval(timer)
      window.removeEventListener('message', onMessage)
    }
    window.addEventListener('message', onMessage)
  })

  const res = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: MS_CLIENT_ID,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      scope: SCOPE,
    }),
  })
  const data = await res.json()
  if (!res.ok || !data.access_token) throw new Error(data.error || 'token_failed')
  return data.access_token
}

// ── Abruf ───────────────────────────────────────────────────────────────────

async function graphAll(url, token) {
  const out = []
  let next = url
  while (next) {
    const res = await fetch(next, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) throw new Error(`graph_${res.status}`)
    const data = await res.json()
    out.push(...(data.value ?? []))
    next = data['@odata.nextLink'] || null
  }
  return out
}

/**
 * Alle Listen mit Aufgaben und Schritten. onProgress(done, total) für die Anzeige.
 * "Markierte E-Mails" (Outlook) bleibt weg - das sind keine eigenen Aufgaben.
 */
export async function fetchMsTodo(token, onProgress) {
  const lists = (await graphAll(`${GRAPH}/me/todo/lists`, token))
    .filter((l) => l.wellknownListName !== 'flaggedEmails')
  const result = []
  for (let i = 0; i < lists.length; i++) {
    onProgress?.(i, lists.length)
    const tasks = await graphAll(`${GRAPH}/me/todo/lists/${lists[i].id}/tasks?$top=100&$expand=checklistItems`, token)
    result.push({ name: lists[i].displayName, tasks })
  }
  onProgress?.(lists.length, lists.length)
  return result
}

// ── Umsetzung (rein, testbar) ───────────────────────────────────────────────

const DAY_CODES = { monday: 'MO', tuesday: 'TU', wednesday: 'WE', thursday: 'TH', friday: 'FR', saturday: 'SA', sunday: 'SU' }

/** Microsoft-Wiederholung -> Merkio-Regel; nicht abbildbar -> Markierung, die der Server verwirft und zählt. */
export function mapRecurrence(recurrence) {
  const p = recurrence?.pattern
  if (!p) return null
  const interval = Math.max(1, Number(p.interval) || 1)
  const iv = interval > 1 ? `;INTERVAL=${interval}` : ''
  let rule = null
  if (p.type === 'daily') rule = `FREQ=DAILY${iv}`
  else if (p.type === 'weekly') {
    const days = (p.daysOfWeek ?? []).map((d) => DAY_CODES[String(d).toLowerCase()]).filter(Boolean)
    rule = `FREQ=WEEKLY${iv}${days.length ? `;BYDAY=${days.join(',')}` : ''}`
  } else if (p.type === 'absoluteMonthly' && p.dayOfMonth) rule = `FREQ=MONTHLY${iv};BYMONTHDAY=${p.dayOfMonth}`
  else if (p.type === 'absoluteYearly') rule = `FREQ=YEARLY${iv}`
  return (rule && normalizeRule(rule, null)) || 'X-UNSUPPORTED'
}

const isUtc = (tz) => !tz || /^(utc|etc\/utc|tzone:\/\/microsoft\/utc)$/i.test(tz)

/** Graph-Zeitangabe { dateTime, timeZone } -> { day, time } in der Zeitzone des Browsers. */
export function msLocal(value, tz) {
  if (!value?.dateTime) return null
  const raw = value.dateTime.slice(0, 19)
  if (!isUtc(value.timeZone)) return { day: raw.slice(0, 10), time: raw.slice(11, 16) }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(`${raw}Z`))
  const g = (t) => parts.find((p) => p.type === t).value
  return { day: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` }
}

function msInstant(value) {
  if (!value?.dateTime) return null
  const raw = value.dateTime.slice(0, 19)
  const d = new Date(isUtc(value.timeZone) ? `${raw}Z` : raw)
  return isNaN(d) ? null : d.toISOString()
}

// Notizen in To Do sind meist schlichtes HTML: Absätze/Umbrüche zu Zeilen, Rest weg.
function stripHtml(html) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return html
    .replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => entities[e])
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\n{3,}/g, '\n\n')
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)
}

/** Eine Microsoft-Aufgabe -> Merkio-Importeintrag (oder null ohne Titel). */
export function mapTask(task, tz) {
  const name = (task.title ?? '').trim().slice(0, 255)
  if (!name) return null
  const item = { name, priority: task.importance === 'high' ? 'A' : task.importance === 'low' ? 'C' : 'B' }

  const body = task.body?.content ?? ''
  const content = (task.body?.contentType === 'html' ? stripHtml(body) : body).trim()
  if (content) item.content = content.slice(0, 100000)

  const due = msLocal(task.dueDateTime, tz)
  if (due) item.dueDate = due.day

  // Erinnerung: Merkio kennt Fälligkeit + Uhrzeit + "so viel vorher" (bis 7 Tage)
  const rem = task.isReminderOn ? msLocal(task.reminderDateTime, tz) : null
  if (rem) {
    if (!item.dueDate) item.dueDate = rem.day
    const before = daysBetween(rem.day, item.dueDate)
    item.dueTime = rem.time
    item.remindOffset = before >= 1 && before <= 7 ? before * 1440 : 0
  }

  const rule = mapRecurrence(task.recurrence)
  if (rule) item.recurrence = rule

  const steps = (task.checklistItems ?? [])
    .filter((c) => (c.displayName ?? '').trim())
    .slice(0, 100)
    .map((c, i) => ({ id: `m${i}${Math.random().toString(36).slice(2, 6)}`, text: c.displayName.trim().slice(0, 500), done: !!c.isChecked }))
  if (steps.length) item.steps = steps

  if (task.status === 'completed') {
    item.checked = true
    const at = msInstant(task.completedDateTime)
    if (at) item.checkedAt = at
  }
  const created = task.createdDateTime ? new Date(task.createdDateTime) : null
  if (created && !isNaN(created)) item.createdAt = created.toISOString()
  return item
}

/** Listen umsetzen; Erledigte nur auf Wunsch. */
export function mapLists(msLists, { tz, includeCompleted = false }) {
  return msLists.map((l) => ({
    name: (l.name ?? '').trim().slice(0, 100) || 'To Do',
    items: l.tasks
      .filter((t) => includeCompleted || t.status !== 'completed')
      .map((t) => mapTask(t, tz))
      .filter(Boolean),
  }))
}

const stamp = (it) => (it.createdAt ? Date.parse(it.createdAt) : 0)

/**
 * Auf 50 Listen und 500 Aufgaben kürzen - gleiche Regel wie der Server: Listen mit der
 * jüngsten Aufgabe bleiben, bei Aufgaben die neuesten. Für die Vorschau.
 */
export function trimImport(lists) {
  const total = lists.reduce((n, l) => n + l.items.length, 0)
  let kept = lists
  if (kept.length > MAX_LISTS) {
    const newest = (l) => l.items.reduce((m, it) => Math.max(m, stamp(it)), 0)
    const keep = new Set([...kept].sort((a, b) => newest(b) - newest(a)).slice(0, MAX_LISTS))
    kept = kept.filter((l) => keep.has(l))
  }
  const all = kept.flatMap((l) => l.items)
  if (all.length > MAX_ITEMS) {
    const keep = new Set([...all].sort((a, b) => stamp(b) - stamp(a)).slice(0, MAX_ITEMS))
    kept = kept.map((l) => ({ ...l, items: l.items.filter((it) => keep.has(it)) }))
  }
  const remaining = kept.reduce((n, l) => n + l.items.length, 0)
  return { lists: kept, skippedLists: lists.length - kept.length, skippedItems: total - remaining }
}
