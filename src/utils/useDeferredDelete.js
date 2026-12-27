import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import api from '../api/client'

const DELAY_MS = 6000 // so lange steht der Hinweis (Snackbar)

/**
 * Löschen mit "Rückgängig": sofort ausblenden, zum Server erst nach dem Hinweis oder beim
 * Verlassen der Ansicht. So bleiben Id, Schritte und Zuweisung bei "Rückgängig" erhalten.
 * Wird die App dazwischen beendet, ist die Aufgabe wieder da - der harmlosere Fehler.
 */
export function useDeferredDelete() {
  const queryClient = useQueryClient()
  const [hidden, setHidden] = useState(() => new Set())
  const pending = useRef(new Map()) // id -> { item, timer }

  const show = useCallback((id) => setHidden((old) => {
    const next = new Set(old)
    next.delete(id)
    return next
  }), [])

  const flush = useCallback(async (id) => {
    const entry = pending.current.get(id)
    if (!entry) return
    clearTimeout(entry.timer)
    pending.current.delete(id)
    const key = ['items', entry.item.listId]
    queryClient.setQueryData(key, (old) => old && { ...old, items: old.items.filter((i) => i.id !== id) })
    try { await api.delete(`/items/${id}`) } catch (err) { console.error('delete failed', err) }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: key }),
      queryClient.invalidateQueries({ queryKey: ['due'] }),
    ])
    show(id) // hat das Löschen nicht geklappt, taucht sie wieder auf
  }, [show, queryClient])

  const remove = useCallback((item) => {
    if (pending.current.has(item.id)) return
    setHidden((old) => new Set(old).add(item.id))
    const timer = setTimeout(() => flush(item.id), DELAY_MS)
    pending.current.set(item.id, { item, timer })
  }, [flush])

  const undo = useCallback((id) => {
    const entry = pending.current.get(id)
    if (!entry) return
    clearTimeout(entry.timer)
    pending.current.delete(id)
    show(id)
  }, [show])

  const flushAll = useCallback(() => {
    for (const id of [...pending.current.keys()]) flush(id)
  }, [flush])

  useEffect(() => {
    window.addEventListener('pagehide', flushAll)
    return () => {
      window.removeEventListener('pagehide', flushAll)
      flushAll()
    }
  }, [flushAll])

  return { hidden, remove, undo, flushAll }
}
