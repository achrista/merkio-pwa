import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getAccessToken } from '../api/client'

const API = import.meta.env.VITE_API_URL ?? 'https://api.merkio.de/api/v1'

/**
 * Hält die Einträge einer Liste per SSE aktuell: Änderungen anderer Geräte landen direkt
 * im Query-Cache ['items', listId]. Der Server sendet benannte Events.
 */
export function useListEvents(listId, { onMessage } = {}) {
  const queryClient = useQueryClient()
  const messageRef = useRef(onMessage)
  useEffect(() => { messageRef.current = onMessage }, [onMessage])

  useEffect(() => {
    if (!listId) return
    const key = ['items', Number(listId)]
    let es = null

    const upsert = (item) => {
      queryClient.setQueryData(key, (old) => {
        const current = old?.items ?? []
        const exists = current.some((i) => i.id === item.id)
        return { ...(old ?? {}), items: exists ? current.map((i) => i.id === item.id ? item : i) : [...current, item] }
      })
    }
    const onUpsert = (e) => { try { upsert(JSON.parse(e.data)) } catch { /* unlesbares Event */ } }
    const onDeleted = (e) => {
      try {
        const { id } = JSON.parse(e.data)
        queryClient.setQueryData(key, (old) => old ? { ...old, items: (old.items ?? []).filter((i) => i.id !== id) } : old)
      } catch { /* unlesbares Event */ }
    }

    // Vorrat: Orte der Liste. Wurde ein Ort gelöscht, sind dessen Artikel jetzt
    // "ohne Ort" (mit neuem updatedAt) → Items neu laden.
    const onLocations = (e) => {
      try {
        const { locations, deletedId } = JSON.parse(e.data)
        queryClient.setQueryData(['locations', Number(listId)], { locations })
        if (deletedId) queryClient.invalidateQueries({ queryKey: key })
      } catch { /* unlesbares Event */ }
    }

    // Liste geändert (z. B. Preise ein/aus). "notify" ist je Person und kommt
    // vom Absender – daher nur die gemeinsamen Felder übernehmen.
    const onListUpdated = (e) => {
      try {
        const { name, showPrices } = JSON.parse(e.data)
        queryClient.setQueryData(['list', Number(listId)], (old) => old && { ...old, name: name ?? old.name, showPrices })
      } catch { /* unlesbares Event */ }
    }
    const onListMessage = (e) => {
      try { messageRef.current?.(JSON.parse(e.data)) } catch { /* unlesbares Event */ }
    }

    function open() {
      const token = getAccessToken()
      if (!token || es) return
      es = new EventSource(`${API}/lists/${listId}/events?access_token=${encodeURIComponent(token)}`)
      es.addEventListener('locations_changed', onLocations)
      es.addEventListener('item_created', onUpsert)
      es.addEventListener('item_updated', onUpsert)
      es.addEventListener('item_deleted', onDeleted)
      es.addEventListener('list_updated', onListUpdated)
      es.addEventListener('list_message', onListMessage)
    }
    function close() {
      if (es) { es.close(); es = null }
    }

    // Unsichtbarer Tab: Verbindung schließen, damit der Server Neues als
    // Benachrichtigung schickt. Beim Zurückkommen neu verbinden und den Stand
    // nachladen – Events aus der Zwischenzeit sind sonst verloren.
    function onVisibility() {
      if (document.visibilityState === 'hidden') {
        close()
      } else {
        open()
        queryClient.invalidateQueries({ queryKey: key })
        queryClient.invalidateQueries({ queryKey: ['list', Number(listId)] })
      }
    }

    if (document.visibilityState !== 'hidden') open()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      close()
    }
  }, [listId, queryClient])
}
