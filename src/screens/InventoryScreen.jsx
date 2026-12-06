import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus, Minus, MapPin, MoreVertical, ShoppingCart, Trash2, Clock, ScanLine } from 'lucide-react'
import api from '../api/client'
import { CATEGORY_ICONS } from '../components/ItemRow'
import InventoryItemModal from '../components/InventoryItemModal'
import LocationsDialog from '../components/LocationsDialog'
import ToShoppingDialog from '../components/ToShoppingDialog'
import ConfirmDialog from '../components/ConfirmDialog'
import BarcodeScanner from '../components/BarcodeScanner'
import MicButton from '../components/MicButton'
import Snackbar from '../components/Snackbar'
import { parseSpokenItems } from '../utils/speech'
import { ScanNameDialog, ScanDetailsDialog } from '../components/ScanDialogs'
import { lookupBarcode, saveBarcodeName } from '../utils/barcode'
import { useListEvents } from '../utils/useListEvents'
import { parseItemInput, isSimilarName } from '../utils/itemInput'
import { resolveCategoryOrder, SHOPPING_CATEGORIES } from '../utils/categories'
import { parseAmount, formatAmount, isOutOfStock, isBelowMin, expiryStatus, compareByName } from '../utils/inventory'

const BLUE = '#0050AA'
const YELLOW = '#FFF000'
const GROUP_KEY = 'merkio_inventory_group'
const ASK_DETAILS_KEY = 'merkio_inventory_scan_details'

function readFlag(key) {
  try { return localStorage.getItem(key) === '1' } catch { return false }
}

function readGroupMode() {
  try { return localStorage.getItem(GROUP_KEY) || 'none' } catch { return 'none' }
}

function formatDate(due) {
  const [y, m, d] = String(due).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' })
}

export default function InventoryScreen({ listName }) {
  const { t } = useTranslation()
  const { groupId, listId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const lid = Number(listId)
  const [newItemName, setNewItemName] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [showSug, setShowSug] = useState(false)
  const [groupMode, setGroupMode] = useState(readGroupMode)
  const [soonOnly, setSoonOnly] = useState(false)
  const [openItem, setOpenItem] = useState(null)
  const [menuFor, setMenuFor] = useState(null)
  const [toShopping, setToShopping] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [dupPrompt, setDupPrompt] = useState(null) // { existing, name, quantity, unit }
  const [snack, setSnack] = useState(null)
  const closeSnack = useCallback(() => setSnack(null), [])
  const [showLocations, setShowLocations] = useState(false)
  const [notice, setNotice] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [scanMode, setScanMode] = useState('in')
  const [namePrompt, setNamePrompt] = useState(null) // { code, resolve }
  const [detailsPrompt, setDetailsPrompt] = useState(null) // { item, resolve }
  const [askDetails, setAskDetails] = useState(() => readFlag(ASK_DETAILS_KEY))
  const [confirmMapping, setConfirmMapping] = useState(null) // { code, name, iconKey }

  const { data, isLoading, error } = useQuery({
    queryKey: ['items', lid],
    queryFn: () => api.get(`/lists/${listId}/items`).then((r) => r.data),
  })
  const { data: locData } = useQuery({
    queryKey: ['locations', lid],
    queryFn: () => api.get(`/lists/${listId}/locations`).then((r) => r.data),
  })
  const { data: settingsData } = useQuery({
    queryKey: ['groupSettings', Number(groupId)],
    queryFn: () => api.get(`/groups/${groupId}/settings`).then((r) => r.data),
    enabled: !!groupId,
  })

  useListEvents(listId)

  const items = data?.items ?? []
  const locations = locData?.locations ?? []
  const categoryOrder = resolveCategoryOrder(settingsData?.settings?.categoryOrder, SHOPPING_CATEGORIES)

  useEffect(() => { try { localStorage.setItem(GROUP_KEY, groupMode) } catch { /* egal */ } }, [groupMode])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(timer)
  }, [notice])

  // Vorschläge wie bei der Einkaufsliste
  useEffect(() => {
    const q = newItemName.trim()
    if (q.length < 2) { setSuggestions([]); return }
    let active = true
    const timer = setTimeout(async () => {
      try {
        const res = await api.get('/suggestions', { params: { q } })
        if (active) { setSuggestions(res.data.suggestions ?? []); setShowSug(true) }
      } catch { if (active) setSuggestions([]) }
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [newItemName])

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['items', lid] })
  }, [queryClient, lid])

  const replaceItem = useCallback((item) => {
    queryClient.setQueryData(['items', lid], (old) => old
      ? { ...old, items: (old.items ?? []).map((i) => (i.id === item.id ? item : i)) }
      : old)
  }, [queryClient, lid])

  // Bestand ±: sofort anzeigen, dann den Server-Stand übernehmen (der rechnet atomar).
  async function adjust(item, delta) {
    const current = parseAmount(item.quantity)
    if (current === null) { setOpenItem(item); return }
    replaceItem({ ...item, quantity: formatAmount(Math.max(0, current + delta), item.quantity) })
    try {
      const r = await api.post(`/items/${item.id}/adjust`, { delta })
      replaceItem(r.data.item)
      return r.data.item
    } catch (err) {
      console.error('adjust failed', err)
      invalidate()
      return null
    }
  }

  async function patchItem(item, patch) {
    const cached = queryClient.getQueryData(['items', lid])
    const fresh = (cached?.items ?? []).find((i) => i.id === item.id)
    try {
      const r = await api.patch(`/items/${item.id}`, { ...patch, baseUpdatedAt: fresh?.updatedAt ?? item.updatedAt })
      replaceItem(r.data.item)
    } catch (err) {
      if (err.response?.status === 409) setNotice(t('inventory.conflict'))
      else console.error('patch failed', err)
      invalidate()
    }
  }

  async function deleteItem(item) {
    try {
      await api.delete(`/items/${item.id}`)
      queryClient.setQueryData(['items', lid], (old) => old ? { ...old, items: old.items.filter((i) => i.id !== item.id) } : old)
    } catch (err) {
      console.error('delete failed', err)
      invalidate()
    }
  }

  async function createItem(name, quantity, unit) {
    setNewItemName('')
    setShowSug(false)
    try {
      await api.post(`/lists/${listId}/items`, { name, quantity: quantity || '1', ...(unit ? { unit } : {}) })
      invalidate()
    } catch (err) {
      console.error('create failed', err)
      setNewItemName([name, quantity, unit].filter(Boolean).join(' '))
    }
  }

  function addItem(text = newItemName) {
    const trimmed = text.trim()
    if (!trimmed) return
    const { name, quantity, unit } = parseItemInput(trimmed)
    const existing = items.find((i) => isSimilarName(i.name, name))
    if (existing) {
      setShowSug(false)
      setDupPrompt({ existing, name, quantity, unit })
      return
    }
    createItem(name, quantity, unit)
  }

  // Gesprochen: in mehrere Artikel zerlegen; vorhandene im Bestand erhöhen, neue anlegen.
  async function addSpoken(text) {
    setNewItemName('')
    const parsed = await parseSpokenItems(text)
    const done = [] // für Rückgängig: { created } | { adjusted, delta }
    for (const entry of parsed) {
      const existing = freshItems().find((i) => isSimilarName(i.name, entry.name))
      const delta = entry.quantity ? parseAmount(entry.quantity) : 1
      try {
        if (existing && delta > 0 && parseAmount(existing.quantity) !== null) {
          const res = await adjust(existing, delta)
          if (res) done.push({ adjusted: res, delta })
        } else if (!existing) {
          const body = { name: entry.name, quantity: entry.quantity || '1' }
          if (entry.unit) body.unit = entry.unit
          const r = await api.post(`/lists/${listId}/items`, body)
          done.push({ created: r.data.item })
        }
      } catch (err) { console.error('spoken item failed', err) }
    }
    invalidate()
    if (!done.length) return
    setSnack({
      text: done.length === 1 ? t('todo.added_one') : t('todo.added_many', { count: done.length }),
      action: {
        label: t('todo.undo'),
        run: async () => {
          for (const d of done) {
            try {
              if (d.created) await api.delete(`/items/${d.created.id}`)
              else await api.post(`/items/${d.adjusted.id}/adjust`, { delta: -d.delta })
            } catch { /* schon geändert */ }
          }
          invalidate()
        },
      },
    })
  }

  // Doppelter Artikel: Bestand um die eingegebene Menge erhöhen (ohne Angabe um 1).
  async function confirmIncrease() {
    const { existing, quantity } = dupPrompt
    setDupPrompt(null)
    setNewItemName('')
    const delta = quantity ? parseAmount(quantity) : 1
    if (delta === null || delta <= 0 || parseAmount(existing.quantity) === null) {
      setOpenItem(existing)
      return
    }
    await adjust(existing, delta)
  }

  // ── Barcode-Scan ─────────────────────────────────────────────────────────
  const freshItems = () => queryClient.getQueryData(['items', lid])?.items ?? []
  const askName = (code) => new Promise((resolve) => setNamePrompt({ code, resolve }))
  const askItemDetails = (item) => new Promise((resolve) => setDetailsPrompt({ item, resolve }))

  // Code → vorhandener Artikel oder { name, iconKey }; null = übersprungen.
  async function resolveCode(code) {
    const byCode = freshItems().find((i) => i.barcode === code)
    if (byCode) return { item: byCode, name: byCode.name, iconKey: byCode.iconKey }
    const res = await lookupBarcode(groupId, code)
    let product = res.found ? { name: res.name, iconKey: res.iconKey } : null
    if (!product) {
      product = await askName(code)
      if (!product) return null
      await saveBarcodeName(groupId, code, product.name, product.iconKey)
    }
    const similar = freshItems().find((i) => isSimilarName(i.name, product.name))
    return { ...product, item: similar }
  }

  async function onScan(code, mode) {
    const r = await resolveCode(code)
    if (!r) return null
    let target = r.item
    if (mode === 'out') {
      if (!target) return { text: t('scan.out_missing', { name: r.name }), ok: false }
      if (parseAmount(target.quantity) === null) return { text: t('scan.not_countable', { name: target.name }), ok: false }
      const updated = (await adjust(target, -1)) ?? target
      const text = t('scan.out_done', { name: updated.name, qty: [updated.quantity, updated.unit].filter(Boolean).join(' ') })
      if (isBelowMin(updated) || isOutOfStock(updated)) {
        return { text: `${text} ${t('scan.low_stock')}`, action: { label: t('inventory.to_shopping'), run: () => setToShopping(updated) } }
      }
      return { text }
    }
    // Einräumen
    if (target) {
      if (parseAmount(target.quantity) === null) return { text: t('scan.not_countable', { name: target.name }), ok: false }
      const updated = (await adjust(target, 1)) ?? target
      if (!target.barcode) patchItem(updated, { barcode: code })
      if (askDetails) {
        const details = await askItemDetails(updated)
        if (details) await patchItem(updated, details)
      }
      return { text: t('scan.in_counted', { name: updated.name, qty: [updated.quantity, updated.unit].filter(Boolean).join(' ') }) }
    }
    const res = await api.post(`/lists/${listId}/items`, {
      name: r.name, quantity: '1', barcode: code, ...(r.iconKey ? { iconKey: r.iconKey, category: r.iconKey } : {}),
    })
    target = res.data.item
    queryClient.setQueryData(['items', lid], (old) => old
      ? { ...old, items: old.items.some((i) => i.id === target.id) ? old.items : [...old.items, target] }
      : old)
    if (askDetails) {
      const details = await askItemDetails(target)
      if (details) await patchItem(target, details)
    }
    return { text: t('scan.in_created', { name: target.name }) }
  }

  function toggleAskDetails() {
    setAskDetails((v) => {
      try { localStorage.setItem(ASK_DETAILS_KEY, v ? '0' : '1') } catch { /* egal */ }
      return !v
    })
  }

  // Erkannten Namen geändert → für die Gruppe merken?
  function saveFromModal(item, patch) {
    patchItem(item, patch)
    if (item.barcode && patch.name && patch.name !== item.name) {
      setConfirmMapping({ code: item.barcode, name: patch.name, iconKey: patch.iconKey })
    }
  }

  const isSoon = (i) => expiryStatus(i.dueDate) !== null
  const visible = soonOnly ? items.filter(isSoon) : items
  const inStock = visible.filter((i) => !isOutOfStock(i)).sort(compareByName)
  const outOfStock = visible.filter(isOutOfStock).sort(compareByName)

  function buildGroups() {
    if (groupMode === 'location') {
      const groups = locations
        .map((l) => ({ key: `loc-${l.id}`, label: `📍 ${l.name}`, items: inStock.filter((i) => i.locationId === l.id) }))
        .filter((g) => g.items.length)
      const known = new Set(locations.map((l) => l.id))
      const rest = inStock.filter((i) => !i.locationId || !known.has(i.locationId))
      if (rest.length) groups.push({ key: 'loc-none', label: t('inventory.no_location'), items: rest })
      return groups
    }
    if (groupMode === 'category') {
      const groups = []
      const used = new Set()
      for (const key of categoryOrder) {
        const its = inStock.filter((i) => (i.iconKey || 'other') === key)
        its.forEach((i) => used.add(i.id))
        if (its.length) groups.push({ key: `cat-${key}`, label: `${CATEGORY_ICONS[key] ?? '📦'} ${t('items.cat_' + key)}`, items: its })
      }
      const rest = inStock.filter((i) => !used.has(i.id))
      if (rest.length) groups.push({ key: 'cat-rest', label: `📦 ${t('items.cat_other')}`, items: rest })
      return groups
    }
    if (groupMode === 'expiry') {
      const byDate = (a, b) => String(a.dueDate).localeCompare(String(b.dueDate)) || compareByName(a, b)
      const expired = inStock.filter((i) => expiryStatus(i.dueDate) === 'expired').sort(byDate)
      const soon = inStock.filter((i) => expiryStatus(i.dueDate) === 'soon').sort(byDate)
      const later = inStock.filter((i) => i.dueDate && !expiryStatus(i.dueDate)).sort(byDate)
      const none = inStock.filter((i) => !i.dueDate)
      return [
        { key: 'exp-expired', label: t('inventory.expired'), items: expired },
        { key: 'exp-soon', label: t('inventory.expiring_soon'), items: soon },
        { key: 'exp-later', label: t('inventory.expiring_later'), items: later },
        { key: 'exp-none', label: t('inventory.no_expiry'), items: none },
      ].filter((g) => g.items.length)
    }
    return null
  }
  const groups = buildGroups()

  const renderRow = (item, out = false) => {
    const qtyNum = parseAmount(item.quantity)
    const counting = qtyNum !== null
    const loc = locations.find((l) => l.id === item.locationId)
    const exp = expiryStatus(item.dueDate)
    const below = !out && isBelowMin(item)
    return (
      <div key={item.id} className={`relative bg-white rounded-xl shadow-sm flex items-center px-3 py-2 gap-2.5 ${out ? 'opacity-60' : ''}`}>
        <button onClick={() => setOpenItem(item)} className="flex-1 min-w-0 text-left">
          <div className="text-sm truncate text-gray-800">
            <span className="mr-1">{CATEGORY_ICONS[item.iconKey] ?? '📦'}</span>
            {item.name}
          </div>
          {(loc || item.dueDate || below) && (
            <div className="text-xs mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 items-center">
              {loc && <span className="text-gray-400 inline-flex items-center gap-0.5"><MapPin size={11} />{loc.name}</span>}
              {item.dueDate && (
                <span className={exp === 'expired' ? 'text-red-600 font-medium' : exp === 'soon' ? 'text-amber-600 font-medium' : 'text-gray-400'}>
                  {t('inventory.best_before_short')} {formatDate(item.dueDate)}
                </span>
              )}
              {below && <span className="text-amber-700 bg-amber-100 rounded px-1">{t('inventory.below_min', { min: item.minQuantity })}</span>}
            </div>
          )}
        </button>

        {counting ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => adjust(item, -1)}
              disabled={qtyNum <= 0}
              aria-label={t('inventory.decrease')}
              className="w-7 h-7 rounded-full border flex items-center justify-center disabled:opacity-30"
              style={{ borderColor: 'var(--pill-border)', color: 'var(--pill-fg)' }}
            >
              <Minus size={14} />
            </button>
            <span className="text-sm font-semibold text-gray-800 min-w-[2.5rem] text-center tabular-nums">
              {item.quantity || '0'}{item.unit ? <span className="text-xs font-normal text-gray-400 ml-0.5">{item.unit}</span> : null}
            </span>
            <button
              onClick={() => adjust(item, 1)}
              aria-label={t('inventory.increase')}
              className="w-7 h-7 rounded-full border-2 flex items-center justify-center"
              style={{ borderColor: BLUE, color: BLUE }}
            >
              <Plus size={14} />
            </button>
          </div>
        ) : (
          <span className="text-xs text-gray-500 shrink-0 max-w-[6rem] truncate">{[item.quantity, item.unit].filter(Boolean).join(' ')}</span>
        )}

        <button onClick={() => setMenuFor(menuFor === item.id ? null : item.id)} aria-label={t('common.menu')} className="text-gray-400 p-0.5 shrink-0">
          <MoreVertical size={18} />
        </button>
        {menuFor === item.id && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuFor(null)} />
            <div className="absolute right-2 top-full -mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-[12rem]">
              <button onClick={() => { setMenuFor(null); setToShopping(item) }} className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm hover:bg-blue-50 text-gray-800">
                <ShoppingCart size={15} /> {t('inventory.to_shopping')}
              </button>
              <button onClick={() => { setMenuFor(null); setConfirmDelete(item) }} className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm hover:bg-red-50 text-red-600">
                <Trash2 size={15} /> {t('common.delete')}
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  const groupOptions = [
    ['none', t('inventory.group_none')],
    ['location', t('inventory.group_location')],
    ['category', t('inventory.group_category')],
    ['expiry', t('inventory.group_expiry')],
  ]

  return (
    <div className="flex flex-col h-full">
      <div className="hidden min-[900px]:flex items-center px-4 h-14 shrink-0 gap-3" style={{ backgroundColor: BLUE }}>
        <button onClick={() => navigate(`/groups/${groupId}/lists`)} className="text-white"><ArrowLeft size={22} /></button>
        <span className="text-white font-semibold text-lg truncate">{listName}</span>
        <button onClick={() => setShowLocations(true)} title={t('inventory.manage_locations')} className="ml-auto shrink-0 text-white">
          <MapPin size={22} />
        </button>
      </div>
      <div className="min-[900px]:hidden flex items-center px-4 py-2 bg-blue-50 border-b border-blue-100 gap-2">
        <button onClick={() => navigate(`/groups/${groupId}/lists`)} className="text-blue-800"><ArrowLeft size={18} /></button>
        <span className="font-medium text-sm text-blue-900 truncate">{listName}</span>
        <button onClick={() => setShowLocations(true)} title={t('inventory.manage_locations')} className="ml-auto shrink-0 text-blue-800">
          <MapPin size={18} />
        </button>
      </div>

      <div className="px-4 py-3 bg-white border-b border-gray-100 flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder={t('inventory.add_placeholder')}
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            onFocus={() => suggestions.length && setShowSug(true)}
            onBlur={() => setTimeout(() => setShowSug(false), 150)}
            className="w-full border border-gray-200 rounded-lg pl-4 pr-10 py-2 text-sm focus:outline-none focus:border-blue-400"
          />
          <MicButton
            hidden={!!newItemName}
            onPartial={setNewItemName}
            onFinal={addSpoken}
            onError={(text) => setSnack({ text })}
          />
          {showSug && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto">
              {suggestions.map((s) => (
                <button key={s} onMouseDown={(e) => { e.preventDefault(); setShowSug(false); setSuggestions([]); addItem(s) }}
                  className="block w-full text-left px-4 py-2 text-sm hover:bg-blue-50">{s}</button>
              ))}
            </div>
          )}
        </div>
        <button onClick={() => setScanOpen(true)} title={t('scan.title')} aria-label={t('scan.title')}
          className="px-3 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">
          <ScanLine size={18} />
        </button>
        <button onClick={() => addItem()} disabled={!newItemName.trim()}
          className="px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40" style={{ backgroundColor: BLUE }}>
          <Plus size={18} />
        </button>
      </div>

      <div className="px-4 py-2 bg-white border-b border-gray-100 flex gap-2 items-center">
        <select
          value={groupMode}
          onChange={(e) => setGroupMode(e.target.value)}
          aria-label={t('inventory.group_label')}
          className="text-xs border rounded-full px-3 py-1.5 bg-transparent"
          style={{ color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
        >
          {groupOptions.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <button
          onClick={() => setSoonOnly((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border"
          style={soonOnly ? { backgroundColor: YELLOW, color: BLUE, borderColor: YELLOW } : { color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
        >
          <Clock size={14} /> {t('inventory.filter_soon')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
        {isLoading && <div className="text-center py-16 text-gray-400">{t('common.loading')}</div>}
        {!isLoading && error && <div className="text-center py-16 text-red-500">{t('common.error', { msg: error.message })}</div>}
        {!isLoading && !error && items.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <p className="text-lg font-medium">{t('inventory.empty')}</p>
            <p className="text-sm mt-1">{t('inventory.empty_hint')}</p>
          </div>
        )}
        {!isLoading && soonOnly && items.length > 0 && visible.length === 0 && (
          <div className="text-center py-16 text-gray-400 text-sm">{t('inventory.none_soon')}</div>
        )}

        {groups
          ? groups.map((g) => (
              <div key={g.key} className="space-y-1.5">
                <div className="flex items-center gap-2 pt-2 pb-0.5">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{g.label}</span>
                  <span className="text-xs text-gray-400">({g.items.length})</span>
                </div>
                {g.items.map((i) => renderRow(i))}
              </div>
            ))
          : inStock.map((i) => renderRow(i))}

        {outOfStock.length > 0 && (
          <>
            <div className="text-xs text-gray-400 font-medium pt-3">{t('inventory.out_of_stock_header', { count: outOfStock.length })}</div>
            {outOfStock.map((i) => renderRow(i, true))}
          </>
        )}
      </div>

      {notice && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-gray-800 text-white text-sm rounded-lg px-4 py-2 shadow-lg">{notice}</div>
      )}

      {openItem && (
        <InventoryItemModal
          item={items.find((i) => i.id === openItem.id) ?? openItem}
          listId={lid}
          locations={locations}
          onClose={() => setOpenItem(null)}
          onSave={(patch) => { saveFromModal(openItem, patch); setOpenItem(null) }}
          onDelete={() => { setConfirmDelete(openItem); setOpenItem(null) }}
        />
      )}

      {scanOpen && (
        <BarcodeScanner
          modes={[['in', t('scan.mode_in')], ['out', t('scan.mode_out')]]}
          mode={scanMode}
          onModeChange={setScanMode}
          onCode={onScan}
          paused={!!namePrompt || !!detailsPrompt || !!toShopping}
          onClose={() => setScanOpen(false)}
          extra={scanMode === 'in' && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={askDetails} onChange={toggleAskDetails} />
              {t('scan.ask_details')}
            </label>
          )}
        />
      )}
      {namePrompt && (
        <ScanNameDialog code={namePrompt.code} onDone={(v) => { namePrompt.resolve(v); setNamePrompt(null) }} />
      )}
      {detailsPrompt && (
        <ScanDetailsDialog item={detailsPrompt.item} locations={locations} onDone={(v) => { detailsPrompt.resolve(v); setDetailsPrompt(null) }} />
      )}
      {confirmMapping && (
        <ConfirmDialog
          title={t('scan.remember_title')}
          message={t('scan.remember_message', { name: confirmMapping.name })}
          confirmLabel={t('scan.remember_yes')}
          onCancel={() => setConfirmMapping(null)}
          onConfirm={() => {
            const m = confirmMapping
            setConfirmMapping(null)
            saveBarcodeName(groupId, m.code, m.name, m.iconKey).catch((err) => console.error('mapping failed', err))
          }}
        />
      )}

      {showLocations && (
        <LocationsDialog listId={lid} locations={locations} items={items} onClose={() => setShowLocations(false)} />
      )}

      {toShopping && (
        <ToShoppingDialog
          groupId={Number(groupId)}
          item={toShopping}
          onClose={() => setToShopping(null)}
          onDone={(msg) => { setToShopping(null); setNotice(msg) }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={t('inventory.delete_title')}
          message={t('inventory.delete_message', { name: confirmDelete.name })}
          confirmLabel={t('common.delete')}
          danger
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { deleteItem(confirmDelete); setConfirmDelete(null) }}
        />
      )}

      {dupPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="bg-white rounded-2xl p-6 w-80 shadow-xl space-y-4">
            <h3 className="font-semibold text-gray-800">{t('inventory.dup_title')}</h3>
            <p className="text-sm text-gray-500">{t('inventory.dup_message', { name: dupPrompt.existing.name })}</p>
            <div className="flex flex-col gap-2">
              <button onClick={confirmIncrease} className="w-full px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ backgroundColor: BLUE }}>
                {t('inventory.dup_increase', { amount: dupPrompt.quantity || '1' })}
              </button>
              <button onClick={() => { const d = dupPrompt; setDupPrompt(null); createItem(d.name, d.quantity, d.unit) }}
                className="w-full px-4 py-2 rounded-lg text-sm text-gray-700 border border-gray-300">
                {t('items.dup_add_new')}
              </button>
              <button onClick={() => { const d = dupPrompt; setDupPrompt(null); setNewItemName([d.name, d.quantity, d.unit].filter(Boolean).join(' ')) }}
                className="w-full px-4 py-2 text-sm text-gray-500">
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      <Snackbar message={snack} onClose={closeSnack} />
    </div>
  )
}
