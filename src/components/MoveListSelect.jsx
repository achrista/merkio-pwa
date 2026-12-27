import { useTranslation } from 'react-i18next'
import { useQuery, useQueries } from '@tanstack/react-query'
import api from '../api/client'
import { memberDisplayName } from './ItemRow'

/**
 * "Liste: Haushalt" im Detail eines To-dos: alle eigenen To-do-Listen, nach Gruppen.
 * Unsichtbar, solange es kein anderes Ziel gibt. value/onChange: { id, name, groupId }.
 */
export default function MoveListSelect({ listId, value, onChange, assignedIds, members }) {
  const { t } = useTranslation()
  const { data: groupsData } = useQuery({
    queryKey: ['groups'],
    queryFn: () => api.get('/groups').then((r) => r.data),
    staleTime: 60_000,
  })
  const groups = (groupsData?.groups ?? []).filter((g) => g.role !== 'pending')
  const results = useQueries({
    queries: groups.map((g) => ({
      queryKey: ['lists', g.id],
      queryFn: () => api.get(`/groups/${g.id}/lists`).then((r) => r.data),
      staleTime: 60_000,
    })),
  })
  const sections = groups
    .map((g, i) => ({
      group: g,
      lists: (results[i]?.data?.lists ?? []).filter((l) => l.type === 'todo').map((l) => ({ id: l.id, name: l.name, groupId: g.id })),
    }))
    .filter((s) => s.lists.length)
  const all = sections.flatMap((s) => s.lists)
  const current = all.find((l) => l.id === listId)
  const otherGroup = value && current && value.groupId !== current.groupId ? value.groupId : null

  const { data: targetMembers } = useQuery({
    queryKey: ['members', otherGroup],
    queryFn: () => api.get(`/groups/${otherGroup}/members`).then((r) => r.data),
    enabled: !!otherGroup && assignedIds.length > 0,
  })
  // Wer in der neuen Gruppe nicht dabei ist, verliert die Zuweisung - vorher sagen
  const dropped = otherGroup && targetMembers
    ? assignedIds.filter((id) => !targetMembers.members.some((m) => m.userId === id && m.role !== 'pending'))
    : []

  if (!current || all.length < 2) return null
  return (
    <div>
      <div className="text-xs text-gray-500 mb-1">{t('todo.list_label')}</div>
      <select
        value={value?.id ?? listId}
        onChange={(e) => {
          const target = all.find((l) => l.id === Number(e.target.value))
          onChange(target.id === listId ? null : target)
        }}
        aria-label={t('todo.list_label')}
        className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-blue-500"
      >
        {sections.map((s) => (
          <optgroup key={s.group.id} label={s.group.name}>
            {s.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </optgroup>
        ))}
      </select>
      {dropped.length > 0 && (
        <div className="text-xs text-amber-600 mt-1">
          {t('todo.move_drops', { names: dropped.map((id) => memberDisplayName(members?.find((m) => m.userId === id))).join(', ') })}
        </div>
      )}
    </div>
  )
}
