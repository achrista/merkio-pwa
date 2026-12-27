import { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import api from '../api/client'
import ItemRow from '../components/ItemRow'
import ItemDetailModal from '../components/ItemDetailModal'
import Snackbar from '../components/Snackbar'
import { formatDue, planBody, todayStr, undoTickBody } from '../utils/todoFormat'
import { useDeferredDelete } from '../utils/useDeferredDelete'

const BLUE = '#0050AA'

// Gemeinsam mit dem Seitenmenü (Zähler): offene To-dos bis in 7 Tagen aus allen Gruppen
export function useDueItems(enabled = true) {
  return useQuery({
    queryKey: ['due'],
    queryFn: () => api.get('/me/due').then((r) => r.data),
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

export function dueBuckets(items, today = todayStr()) {
  const overdue = []
  const now = []
  const soon = []
  for (const it of items) {
    const day = it.dueDate?.slice(0, 10)
    if (!day) continue
    if (day < today) overdue.push(it)
    else if (day === today) now.push(it)
    else soon.push(it)
  }
  return { overdue, now, soon }
}

// Heute-Ansicht: Überfällig · Heute · Demnächst (eingeklappt). Ohne Eingabefeld - neue
// Aufgaben gehören in eine Liste.
export default function TodayScreen() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const { data, isLoading } = useDueItems()
  const [soonOpen, setSoonOpen] = useState(false)
  const [openItem, setOpenItem] = useState(null)
  const [snack, setSnack] = useState(null)
  const deferred = useDeferredDelete()
  const closeSnack = useCallback(() => setSnack(null), [])

  const { data: membersData } = useQuery({
    queryKey: ['members', openItem?.groupId],
    queryFn: () => api.get(`/groups/${openItem.groupId}/members`).then((r) => r.data),
    enabled: !!openItem,
  })

  const refresh = (item) => {
    queryClient.invalidateQueries({ queryKey: ['due'] })
    if (item) queryClient.invalidateQueries({ queryKey: ['items', item.listId] })
  }

  async function patch(item, body) {
    try {
      const res = await api.patch(`/items/${item.id}`, { ...body, baseUpdatedAt: item.updatedAt })
      refresh(item)
      return res.data
    } catch (err) {
      if (err.response?.status !== 409) console.error('patch failed', err)
      refresh(item)
      return null
    }
  }

  async function toggle(item) {
    const res = await patch(item, { checked: true })
    if (res?.previousDueDate !== undefined) {
      setSnack({
        text: t('todo.next_time', { date: formatDue(res.item.dueDate, null, t, i18n.language) }),
        action: { label: t('todo.undo'), run: () => patch(res.item, undoTickBody(res)) },
      })
    }
  }

  async function save(item, body, moveTo) {
    await patch(item, body)
    if (!moveTo) return
    try {
      await api.post(`/items/${item.id}/move`, { listId: moveTo.id })
      queryClient.invalidateQueries({ queryKey: ['items', moveTo.id] })
      setSnack({ text: t('todo.moved', { list: moveTo.name }) })
    } catch (err) {
      setSnack({ text: err.response?.data?.error || t('common.error', { msg: err.message }) })
    }
    refresh(item)
  }

  function remove(item) {
    deferred.remove(item)
    setSnack({ text: t('todo.deleted'), action: { label: t('todo.undo'), run: () => deferred.undo(item.id) } })
  }

  // Nur die hier gezeigten überfälligen Aufgaben, mit Rückgängig
  async function allToToday(items, today) {
    const results = await Promise.all(items.map(async (item) => ({ item, res: await patch(item, planBody(item, today)) })))
    const moved = results.filter((r) => r.res)
    if (!moved.length) return
    setSnack({
      text: t('todo.moved_to_today', { count: moved.length }),
      action: {
        label: t('todo.undo'),
        run: () => moved.forEach(({ item, res }) => patch(res.item, {
          dueDate: item.dueDate.slice(0, 10),
          ...(item.recurrence ? { recurAnchor: item.recurAnchor || item.dueDate.slice(0, 10) } : {}),
        })),
      },
    })
  }

  async function toggleStep(item, step, done) {
    try { await api.post(`/items/${item.id}/steps/${step.id}`, { done }) } catch (err) { console.error(err) }
    refresh(item)
  }

  const { overdue, now, soon } = dueBuckets((data?.items ?? []).filter((i) => !deferred.hidden.has(i.id)), data?.today)

  const row = (item) => (
    <ItemRow
      key={item.id}
      item={item}
      listType="todo"
      subtitle={`${item.listName} · ${item.groupName}`}
      onToggle={() => toggle(item)}
      onClick={() => setOpenItem(item)}
      onStepToggle={(step, d) => toggleStep(item, step, d)}
      onPlan={(day) => patch(item, planBody(item, day))}
    />
  )

  const section = (label, items, action) => items.length > 0 && (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 pt-2 pb-0.5">
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</span>
        <span className="text-xs text-gray-400">({items.length})</span>
        {action}
      </div>
      {items.map(row)}
    </div>
  )

  return (
    <div className="flex flex-col h-full">
      <div className="hidden min-[900px]:flex items-center px-4 h-14 shrink-0" style={{ backgroundColor: BLUE }}>
        <span className="text-white font-semibold text-lg">{t('today.title')}</span>
      </div>
      <div className="min-[900px]:hidden px-4 py-2 bg-blue-50 border-b border-blue-100">
        <span className="font-medium text-sm text-blue-900">{t('today.title')}</span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
        {isLoading && <div className="text-center py-16 text-gray-400">{t('common.loading')}</div>}
        {!isLoading && overdue.length + now.length === 0 && (
          <div className="text-center py-16 text-gray-400">{t('today.empty')}</div>
        )}
        {section(t('today.overdue'), overdue, (
          <button onClick={() => allToToday(overdue, data.today)} className="ml-auto text-xs font-medium px-2 py-1 rounded-lg hover:bg-blue-50" style={{ color: 'var(--pill-fg)' }}>
            {t('todo.all_to_today')}
          </button>
        ))}
        {section(t('today.today'), now)}
        {soon.length > 0 && (
          <div className="space-y-1.5">
            <button onClick={() => setSoonOpen((v) => !v)} className="flex items-center gap-1 pt-3 pb-0.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
              <ChevronRight size={14} className="transition-transform" style={{ transform: soonOpen ? 'rotate(90deg)' : 'none' }} />
              {t('today.soon')} <span className="font-normal text-gray-400 normal-case">({soon.length})</span>
            </button>
            {soonOpen && soon.map(row)}
          </div>
        )}
      </div>

      {openItem && (
        <ItemDetailModal
          item={openItem}
          stores={[]}
          members={membersData?.members ?? []}
          listType="todo"
          onClose={() => setOpenItem(null)}
          onSave={(body, moveTo) => { save(openItem, body, moveTo); setOpenItem(null) }}
          onDelete={() => { remove(openItem); setOpenItem(null) }}
        />
      )}
      <Snackbar message={snack} onClose={closeSnack} />
    </div>
  )
}
