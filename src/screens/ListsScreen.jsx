import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, ShoppingCart, CheckSquare, StickyNote, ChefHat, Package, ChevronRight } from 'lucide-react'
import api from '../api/client'
import { ItemOrListDialog } from '../components/ListDialogs'
import { newClientId } from '../utils/shopping'

const BLUE = '#0050AA'
const YELLOW = '#FFF000'

function ListTypeIcon({ type, size = 20 }) {
  if (type === 'todo') return <CheckSquare size={size} color={BLUE} />
  if (type === 'notes') return <StickyNote size={size} color={BLUE} />
  if (type === 'recipes') return <ChefHat size={size} color={BLUE} />
  if (type === 'inventory') return <Package size={size} color={BLUE} />
  return <ShoppingCart size={size} color={BLUE} />
}

function CreateListDialog({ groupId, lists, onClose, onCreated, onItemAdded }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [type, setType] = useState('shopping')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [itemHint, setItemHint] = useState(null) // Einkaufsliste, auf die der Name passen würde

  const types = [
    ['shopping', t('lists.type_shopping')],
    ['todo', t('lists.type_todo')],
    ['notes', t('lists.type_notes')],
    ['recipes', t('lists.type_recipes')],
    ['inventory', t('lists.type_inventory')],
  ]

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return
    // Klingt der Name nach einem Artikel ("Milch")? Dann nachfragen, ob er auf die
    // Einkaufsliste soll – ein häufiger Fehler beim Einstieg.
    const shopping = lists.find((l) => l.type === 'shopping')
    if (shopping && type === 'shopping') {
      try {
        const res = await api.get(`/groups/${groupId}/list-name-hint`, { params: { name: name.trim() } })
        if (res.data.looksLikeItem) { setItemHint(shopping); return }
      } catch { /* Hinweis ist nur eine Hilfe */ }
    }
    await createList()
  }

  async function createList() {
    setItemHint(null)
    setLoading(true)
    try {
      await api.post(`/groups/${groupId}/lists`, { name: name.trim(), type })
      onCreated()
    } catch {
      setError(t('lists.create_failed'))
    } finally {
      setLoading(false)
    }
  }

  async function addAsItem() {
    const list = itemHint
    setItemHint(null)
    try {
      await api.post(`/lists/${list.id}/items`, { name: name.trim(), clientId: newClientId() })
      onItemAdded(list, name.trim())
    } catch {
      setError(t('items.add_failed'))
    }
  }

  if (itemHint) {
    return (
      <ItemOrListDialog
        name={name.trim()}
        listName={itemHint.name}
        onAddItem={addAsItem}
        onCreateList={createList}
        onClose={() => setItemHint(null)}
      />
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 w-full max-w-sm space-y-4 shadow-xl">
        <h2 className="text-lg font-semibold">{t('lists.new_title')}</h2>
        {error && <div className="text-red-600 text-sm">{error}</div>}
        <input
          autoFocus
          type="text"
          placeholder={t('common.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
        />
        <div className="space-y-1">
          {types.map(([val, label]) => (
            <label key={val} className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-gray-50">
              <input
                type="radio"
                name="type"
                value={val}
                checked={type === val}
                onChange={() => setType(val)}
                style={{ accentColor: BLUE }}
              />
              <ListTypeIcon type={val} size={18} />
              <span className="text-sm text-gray-700">{label}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600">{t('common.cancel')}</button>
          <button
            type="submit"
            disabled={!name.trim() || loading}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: BLUE }}
          >
            {t('common.create')}
          </button>
        </div>
      </form>
    </div>
  )
}

export default function ListsScreen() {
  const { t } = useTranslation()
  const { groupId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showCreate, setShowCreate] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['lists', Number(groupId)],
    queryFn: () => api.get(`/groups/${groupId}/lists`).then((r) => r.data),
  })

  // Group name is not part of the lists response — derive it from the groups list.
  const { data: groupsData } = useQuery({
    queryKey: ['groups'],
    queryFn: () => api.get('/groups').then((r) => r.data),
  })

  const lists = data?.lists ?? []
  const groupName = groupsData?.groups?.find((g) => g.id === Number(groupId))?.name ?? '…'

  return (
    <div className="p-4 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold text-gray-800">{groupName}</h1>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg text-white"
          style={{ backgroundColor: BLUE }}
        >
          <Plus size={16} />
          {t('lists.create_cd')}
        </button>
      </div>

      {isLoading && <div className="text-center py-16 text-gray-400">{t('common.loading')}</div>}
      {error && (
        <div className="text-center py-16 text-red-500">
          <p>{t('common.error', { msg: error.message })}</p>
          <button onClick={() => refetch()} className="text-blue-600 underline mt-2">{t('common.retry')}</button>
        </div>
      )}

      {!isLoading && !error && lists.length === 0 && (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg font-medium">{t('lists.empty_title')}</p>
          <p className="text-sm mt-1">{t('lists.empty_hint')}</p>
        </div>
      )}

      <div className="space-y-2">
        {lists.map((list) => (
          <button
            key={list.id}
            onClick={() => navigate(`/groups/${groupId}/lists/${list.id}/items`)}
            className="flex items-center w-full bg-white rounded-xl px-4 py-3 gap-3 shadow-sm hover:shadow-md transition-shadow text-left"
          >
            <ListTypeIcon type={list.type} />
            <span className="text-gray-800 font-medium flex-1">{list.name}</span>
            <ChevronRight size={18} color="#aaa" />
          </button>
        ))}
      </div>

      {showCreate && (
        <CreateListDialog
          groupId={groupId}
          lists={lists}
          onItemAdded={(list) => {
            setShowCreate(false)
            navigate(`/groups/${groupId}/lists/${list.id}/items`)
          }}
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false)
            queryClient.invalidateQueries({ queryKey: ['lists', Number(groupId)] })
          }}
        />
      )}
    </div>
  )
}
