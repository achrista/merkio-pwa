import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import api from '../api/client'
import { isSimilarName, mergeQuantity } from '../utils/itemInput'

const BLUE = '#0050AA'
const lastListKey = (groupId) => `inventory.shoppingList.${groupId}`

function readLast(groupId) {
  try { return Number(localStorage.getItem(lastListKey(groupId))) || null } catch { return null }
}

/**
 * Vorratsartikel auf eine Einkaufsliste der Gruppe setzen. Steht er dort schon
 * (unscharfer Namensvergleich wie beim Hinzufügen), wird eine angegebene Menge
 * addiert statt ein zweiter Eintrag angelegt.
 */
export default function ToShoppingDialog({ groupId, item, onClose, onDone }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [chosen, setChosen] = useState(() => readLast(groupId))
  const [quantity, setQuantity] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const { data: listsData, isLoading } = useQuery({
    queryKey: ['lists', groupId],
    queryFn: () => api.get(`/groups/${groupId}/lists`).then((r) => r.data),
  })
  const shoppingLists = (listsData?.lists ?? []).filter((l) => l.type === 'shopping')
  const targetId = shoppingLists.some((l) => l.id === chosen) ? chosen : shoppingLists[0]?.id
  const targetName = shoppingLists.find((l) => l.id === targetId)?.name

  async function submit() {
    if (!targetId) return
    setBusy(true)
    setError('')
    try { localStorage.setItem(lastListKey(groupId), String(targetId)) } catch { /* egal */ }
    try {
      const existing = (await api.get(`/lists/${targetId}/items`)).data.items ?? []
      const dup = existing.find((i) => !i.checked && isSimilarName(i.name, item.name))
      const qty = quantity.trim()
      if (dup) {
        if (qty) {
          const merged = mergeQuantity([dup.quantity, dup.unit].filter(Boolean).join(' '), qty)
          await api.patch(`/items/${dup.id}`, { quantity: merged, unit: null, baseUpdatedAt: dup.updatedAt })
          onDone(t('inventory.to_shopping_merged', { name: dup.name, list: targetName }))
        } else {
          onDone(t('inventory.to_shopping_exists', { name: dup.name, list: targetName }))
        }
      } else {
        const body = { name: item.name }
        if (qty) body.quantity = qty
        if (item.iconKey) { body.iconKey = item.iconKey; body.category = item.category || item.iconKey }
        await api.post(`/lists/${targetId}/items`, body)
        onDone(t('inventory.to_shopping_added', { name: item.name, list: targetName }))
      }
      queryClient.invalidateQueries({ queryKey: ['items', targetId] })
    } catch (err) {
      console.error('toShopping failed', err)
      setError(t('items.add_failed'))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl">
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <span className="flex-1 font-semibold text-gray-800 truncate">{t('inventory.to_shopping_title', { name: item.name })}</span>
          <button onClick={onClose} className="text-gray-500"><X size={20} /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          {isLoading ? (
            <p className="text-sm text-gray-400">{t('common.loading')}</p>
          ) : shoppingLists.length === 0 ? (
            <p className="text-sm text-red-600">{t('recipes.no_shopping_list')}</p>
          ) : (
            <>
              {shoppingLists.length > 1 && (
                <select value={targetId} onChange={(e) => setChosen(Number(e.target.value))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
                  {shoppingLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              )}
              <input
                autoFocus
                type="text"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                placeholder={t('inventory.to_shopping_quantity')}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-gray-100">{t('common.cancel')}</button>
          <button onClick={submit} disabled={busy || !targetId} className="px-4 py-1.5 text-sm font-semibold text-white rounded-lg disabled:opacity-40" style={{ backgroundColor: BLUE }}>
            {t('common.add')}
          </button>
        </div>
      </div>
    </div>
  )
}
