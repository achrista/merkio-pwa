import api from '../api/client'

/** Web-Push (v1.0.22): Browser-Benachrichtigungen über den Service Worker. */

export function pushSupported() {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
}

/** iPhone/iPad im Browser (nicht vom Home-Bildschirm gestartet): Push erst nach „Zum Home-Bildschirm“. */
export function needsHomeScreen() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
  return ios && !standalone
}

function keyToBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function registration() {
  return navigator.serviceWorker.ready
}

/** Aktuelles Abo dieses Browsers (oder null). */
export async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? reg.pushManager.getSubscription() : null
}

/**
 * Einschalten. Ergebnis: 'on' | 'denied' | 'server_off' | 'unsupported'
 */
export async function enablePush() {
  if (!pushSupported()) return 'unsupported'
  const { data } = await api.get('/me/web-push/key')
  if (!data.publicKey) return 'server_off'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  const reg = await registration()
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(data.publicKey) })
  }
  await api.post('/me/web-push', sub.toJSON())
  return 'on'
}

/**
 * Beim Abmelden: Der Server schickt nichts mehr an diesen Browser. Das Abo selbst bleibt
 * bestehen, damit Benachrichtigungen nach dem nächsten Anmelden wieder da sind (resumePush).
 */
export async function pausePush(token) {
  const sub = await currentSubscription()
  if (!sub || !token) return
  await api.delete('/me/web-push', { data: { endpoint: sub.endpoint }, headers: { Authorization: `Bearer ${token}` }, _retry: true })
}

/** Nach dem Anmelden: ein vorhandenes Abo dem angemeldeten Konto zuordnen. */
export async function resumePush() {
  const sub = await currentSubscription()
  if (sub) await api.post('/me/web-push', sub.toJSON())
}

export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  try { await api.delete('/me/web-push', { data: { endpoint: sub.endpoint } }) } catch { /* Server vergisst es bei 410 ohnehin */ }
  await sub.unsubscribe()
}
