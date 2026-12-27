/* Merkio Web-Push (v1.0.22) – wird vom generierten Service Worker per importScripts geladen. */
/* eslint-disable no-restricted-globals */
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data && event.data.text() } }
  const title = data.title || 'Merkio'
  const extra = data.data || {}
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: extra,
    // Neue Einträge einer Liste ersetzen die vorige Meldung statt zu stapeln
    tag: extra.type === 'list_items' && extra.listId ? `list-${extra.listId}` : undefined,
    renotify: extra.type === 'list_items',
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const d = event.notification.data || {}
  // Erinnerung und Zuweisung: gleich die Aufgabe öffnen, dort lässt sie sich umplanen
  const item = d.itemId && ['reminder', 'assigned'].includes(d.type) ? `?item=${encodeURIComponent(d.itemId)}` : ''
  const path = d.groupId && d.listId ? `/groups/${d.groupId}/lists/${d.listId}/items${item}` : d.url || '/'
  const target = new URL(path, self.location.origin).href
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) {
        await w.focus()
        if ('navigate' in w) { try { await w.navigate(target) } catch { /* fremder Zustand */ } }
        return
      }
    }
    await self.clients.openWindow(target)
  })())
})
