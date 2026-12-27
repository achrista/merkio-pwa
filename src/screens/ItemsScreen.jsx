import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus, Trash2, StickyNote, UtensilsCrossed, Store, Flag, LayoutList, Pencil, ScanLine, ArrowDownAZ, CalendarClock, ClipboardList, X } from 'lucide-react'
import api from '../api/client'
import NoteEditor from '../components/NoteEditor'
import ItemRow, { CATEGORY_ICONS } from '../components/ItemRow'
import ItemDetailModal from '../components/ItemDetailModal'
import RecipeDialog from '../components/RecipeDialog'
import CategoryOrderDialog from '../components/CategoryOrderDialog'
import { compareByName } from '../utils/inventory'
import BarcodeScanner from '../components/BarcodeScanner'
import { ScanNameDialog } from '../components/ScanDialogs'
import { lookupBarcode, saveBarcodeName } from '../utils/barcode'
import { useListEvents } from '../utils/useListEvents'
import { parseItemInput, isSimilarName, mergeQuantity } from '../utils/itemInput'
import { resolveCategoryOrder, mergeCategoryOrder, SHOPPING_CATEGORIES, TODO_CATEGORIES } from '../utils/categories'
import { parseTaskInput } from '../utils/dateParse'
import { parseSpokenItems } from '../utils/speech'
import { compareByDue, formatDue, planBody, recurrenceLabel, undoTickBody } from '../utils/todoFormat'
import { useDeferredDelete } from '../utils/useDeferredDelete'
import MicButton from '../components/MicButton'
import HistoryChips, { historySuggestionsEnabled } from '../components/HistoryChips'
import Snackbar from '../components/Snackbar'
import ListMenu from '../components/ListMenu'
import { MessageDialog, SaveTemplateDialog, TemplatePickDialog } from '../components/ListDialogs'
import { PhotoViewer } from '../components/ItemPhoto'
import { formatPrice, itemTotalCents, openTotalCents, newClientId, itemLine, shareText, printHtml, titleWithDate } from '../utils/shopping'

const BLUE = '#0050AA'
const YELLOW = '#FFF000'

const AZ_KEY = 'merkio_az_'
const DUE_KEY = 'merkio_due_'

function readFlag(key) {
  try { return localStorage.getItem(key) === '1' } catch { return false }
}

export default function ItemsScreen() {
  const { t, i18n } = useTranslation()
  const { groupId, listId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [newItemName, setNewItemName] = useState('')
  const [openNote, setOpenNote] = useState(null)
  const [openItem, setOpenItem] = useState(null)
  const [showRecipe, setShowRecipe] = useState(false)
  const [dupPrompt, setDupPrompt] = useState(null) // { existing, name, quantity } | null
  const [suggestions, setSuggestions] = useState([])
  const [showSug, setShowSug] = useState(false)
  const [groupByStore, setGroupByStore] = useState(false)
  const [groupByPriority, setGroupByPriority] = useState(false)
  const [groupByCategory, setGroupByCategory] = useState(false)
  // Ansicht „A–Z“ je Liste, nur in diesem Browser gemerkt; die gespeicherte Reihenfolge bleibt unberührt.
  // „Nach Fälligkeit“ (To-do) genauso; beide schließen sich aus.
  const [sortByList, setSortByList] = useState({}) // listId -> 'az' | 'due' | ''
  const sortMode = sortByList[listId] ?? (readFlag(AZ_KEY + listId) ? 'az' : readFlag(DUE_KEY + listId) ? 'due' : '')
  const sortAz = sortMode === 'az'
  function toggleSort(mode) {
    const next = sortMode === mode ? '' : mode
    setSortByList((m) => ({ ...m, [listId]: next }))
    try {
      localStorage.setItem(AZ_KEY + listId, next === 'az' ? '1' : '0')
      localStorage.setItem(DUE_KEY + listId, next === 'due' ? '1' : '0')
    } catch { /* egal */ }
  }
  const [showCatOrder, setShowCatOrder] = useState(false)
  const [noteExpanded, setNoteExpanded] = useState(false)
  const [noteText, setNoteText] = useState('')
  const inputRef = useRef(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanMode, setScanMode] = useState('add')
  const [namePrompt, setNamePrompt] = useState(null) // { code, resolve }
  const [snack, setSnack] = useState(null) // { text, action? }
  const [inputFocused, setInputFocused] = useState(false)
  const [parseDismissed, setParseDismissed] = useState(false) // ✕ am erkannten Termin
  const closeSnack = useCallback(() => setSnack(null), [])
  // v1.0.22
  const [showMessage, setShowMessage] = useState(false)
  const [showSaveTpl, setShowSaveTpl] = useState(false)
  const [showTplPick, setShowTplPick] = useState(false)
  const [viewPhoto, setViewPhoto] = useState(null)
  const [priceHintSeen, setPriceHintSeen] = useState(() => localStorage.getItem('merkio.priceHintSeen') === '1')

  // List meta (type + name) — not included in the items response
  const { data: listMeta } = useQuery({
    queryKey: ['list', Number(listId)],
    queryFn: () => api.get(`/lists/${listId}`).then((r) => r.data.list),
  })

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['items', Number(listId)],
    queryFn: () => api.get(`/lists/${listId}/items`).then((r) => r.data),
  })

  // Stores for this group (for store assignment + grouping)
  const { data: storesData } = useQuery({
    queryKey: ['stores', Number(groupId)],
    queryFn: () => api.get(`/groups/${groupId}/stores`).then((r) => r.data),
    enabled: !!groupId,
  })

  // Group members (for todo assignees)
  const { data: membersData } = useQuery({
    queryKey: ['members', Number(groupId)],
    queryFn: () => api.get(`/groups/${groupId}/members`).then((r) => r.data),
    enabled: !!groupId,
  })

  // Group settings (storesEnabled gate)
  const { data: settingsData } = useQuery({
    queryKey: ['groupSettings', Number(groupId)],
    queryFn: () => api.get(`/groups/${groupId}/settings`).then((r) => r.data),
    enabled: !!groupId,
  })

  // To-dos verschwinden beim Löschen sofort, der Server erfährt es nach dem Hinweis
  const { hidden, remove: removeDeferred, undo: undoDelete, flushAll } = useDeferredDelete()
  useEffect(() => flushAll, [listId, flushAll])
  const items = (data?.items ?? []).filter((i) => !hidden.has(i.id))
  const stores = storesData?.stores ?? []
  const members = membersData?.members ?? []
  const listType = listMeta?.type ?? 'shopping'
  const listName = listMeta?.name ?? '…'
  const isNotes = listType === 'notes'
  const isTodo = listType === 'todo'
  const sortDue = isTodo && sortMode === 'due'
  const storesEnabled = (settingsData?.settings?.storesEnabled ?? 1) === 1
  const activeStores = stores.filter((s) => s.active)
  const canGroupByStore = !isNotes && !isTodo && storesEnabled && activeStores.length > 0
  const canGroupByCategory = true
  // Notizen tragen dieselben Kategorien wie To-dos
  const validCategories = isTodo || isNotes ? TODO_CATEGORIES : SHOPPING_CATEGORIES
  const categoryOrder = resolveCategoryOrder(settingsData?.settings?.categoryOrder, validCategories)

  // Shared group note for this list (visible to all members) – key "list"
  const { data: notesData } = useQuery({
    queryKey: ['listNotes', Number(listId)],
    queryFn: () => api.get(`/lists/${listId}/notes`).then((r) => r.data.notes),
    enabled: !!listId && !isNotes,
  })
  const listNote = notesData?.list ?? null

  // Vorschläge aus dem Verlauf der Gruppe (nur Einkaufslisten)
  const isShopping = listType === 'shopping'
  const { data: historyData } = useQuery({
    queryKey: ['history', Number(listId)],
    queryFn: () => api.get(`/lists/${listId}/suggestions/history`).then((r) => r.data),
    enabled: !!listId && isShopping && historySuggestionsEnabled(),
    staleTime: 60_000,
  })

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['items', Number(listId)] })
    queryClient.invalidateQueries({ queryKey: ['due'] })
  }, [queryClient, listId])

  // Einziger Weg, ein Item zu ändern. Schickt `baseUpdatedAt` mit – den Server-Stand,
  // auf dem die Änderung beruht. Hat jemand anderes (zweiter Tab, Android-App) das
  // Item inzwischen geändert, antwortet der Server mit 409 statt die fremde Änderung
  // zu überschreiben; wir übernehmen dann den Server-Stand.
  //
  // Die Basis wird bewusst aus dem Query-Cache gelesen und nicht aus dem
  // übergebenen `item`: Letzteres kann aus einem länger offenen Dialog stammen,
  // während SSE den Cache laufend aktuell hält.
  const patchItem = useCallback(async (item, patch) => {
    const cached = queryClient.getQueryData(['items', Number(listId)])
    const fresh = (cached?.items ?? []).find((i) => i.id === item.id)
    const baseUpdatedAt = fresh?.updatedAt ?? item.updatedAt
    try {
      const res = await api.patch(`/items/${item.id}`, { ...patch, baseUpdatedAt })
      invalidate()
      return res.data // { item, previousDueDate? }
    } catch (err) {
      if (err.response?.status === 409) {
        // Server ist neuer – unsere Änderung ist überholt und fällt weg.
        invalidate()
        return null
      }
      throw err
    }
  }, [queryClient, listId, invalidate])

  // SSE: Änderungen anderer Geräte landen direkt im Query-Cache;
  // Kurznachrichten der Gruppe erscheinen als Hinweis.
  const onListMessage = useCallback((msg) => {
    const text = t(`message.${msg.kind}`)
    setSnack({ text: t('message.received', { name: msg.actorName, text }) })
  }, [t])
  useListEvents(listId, { onMessage: onListMessage })

  // Aus einer Benachrichtigung (?item=…): die Aufgabe gleich öffnen
  const [searchParams, setSearchParams] = useSearchParams()
  const wantedId = Number(searchParams.get('item')) || null
  useEffect(() => {
    if (!wantedId || !listMeta || !data) return
    const wanted = data.items.find((i) => i.id === wantedId)
    if (!wanted && isFetching) return // älterer Stand aus dem Zwischenspeicher
    if (wanted && listMeta.type === 'todo') setOpenItem(wanted)
    setSearchParams({}, { replace: true })
  }, [wantedId, listMeta, data, isFetching, setSearchParams])

  // Autocomplete (shopping lists only, debounced)
  useEffect(() => {
    if (isNotes || isTodo) { setSuggestions([]); return }
    const q = newItemName.trim()
    if (q.length < 2) { setSuggestions([]); return }
    let active = true
    const timer = setTimeout(async () => {
      try {
        const res = await api.get('/suggestions', { params: { q, listId } })
        if (active) { setSuggestions(res.data.suggestions ?? []); setShowSug(true) }
      } catch { if (active) setSuggestions([]) }
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [newItemName, isNotes, isTodo, listId])

  // To-do: Termin, Uhrzeit, Wiederholung im Text erkennen ("Müll raus jeden Di 19 Uhr")
  const lang = (i18n.language || 'de').slice(0, 2)
  const parsedTask = useMemo(
    () => (isTodo && !parseDismissed ? parseTaskInput(newItemName, { lang }) : null),
    [isTodo, parseDismissed, newItemName, lang],
  )
  useEffect(() => { if (!newItemName) setParseDismissed(false) }, [newItemName])

  async function createItem(itemName, quantity, unit, extra = {}) {
    setNewItemName('')
    setShowSug(false)
    try {
      const body = { name: itemName, clientId: newClientId(), ...extra }
      if (quantity) body.quantity = quantity
      if (unit) body.unit = unit
      const res = await api.post(`/lists/${listId}/items`, body)
      invalidate()
      queryClient.invalidateQueries({ queryKey: ['history', Number(listId)] })
      return res.data.item
    } catch (err) {
      console.error('addItem failed', err)
      setNewItemName([itemName, quantity, unit].filter(Boolean).join(' '))
      return null
    }
  }

  async function addItem(name = newItemName) {
    const trimmed = name.trim()
    if (!trimmed) return
    // Notizen/To-dos: unverändert (keine Mengen-/Duplikat-Logik)
    if (isNotes || isTodo) {
      setNewItemName('')
      setShowSug(false)
      let body = isNotes ? { name: trimmed, content: '' } : { name: trimmed }
      if (isTodo && parsedTask?.found) {
        body = { name: parsedTask.name, dueDate: parsedTask.dueDate }
        if (parsedTask.dueTime) body.dueTime = parsedTask.dueTime
        if (parsedTask.recurrence) body.recurrence = parsedTask.recurrence
      }
      try {
        await api.post(`/lists/${listId}/items`, { ...body, clientId: newClientId() })
        invalidate()
      } catch (err) {
        console.error('addItem failed', err)
        setNewItemName(trimmed)
      }
      return
    }
    // Einkaufsliste: Name + Menge trennen und auf Duplikat prüfen
    const { name: itemName, quantity, unit } = parseItemInput(trimmed)
    const dup = items.find((i) => !i.checked && isSimilarName(i.name, itemName))
    if (dup) {
      setShowSug(false)
      setDupPrompt({ existing: dup, name: itemName, quantity, unit })
      return
    }
    await createItem(itemName, quantity, unit)
  }

  async function confirmMerge() {
    const { existing, quantity, unit } = dupPrompt
    setDupPrompt(null)
    setNewItemName('')
    const existingQty = [existing.quantity, existing.unit].filter(Boolean).join(' ')
    const merged = mergeQuantity(existingQty, [quantity, unit].filter(Boolean).join(' '))
    try {
      await patchItem(existing, { quantity: merged, unit: null })
    } catch (err) { console.error('merge failed', err) }
  }

  function addDupAsNew() {
    const { name: itemName, quantity, unit } = dupPrompt
    setDupPrompt(null)
    createItem(itemName, quantity, unit)
  }

  function pickSuggestion(s) {
    setShowSug(false)
    setSuggestions([])
    addItem(s)
  }

  async function toggleItem(item) {
    try {
      const res = await patchItem(item, { checked: !item.checked })
      // Wiederkehrende Aufgabe: ist weitergesprungen statt abgehakt
      if (res?.previousDueDate !== undefined) {
        setSnack({
          text: t('todo.next_time', { date: formatDue(res.item.dueDate, null, t, i18n.language) }),
          action: { label: t('todo.undo'), run: () => patchItem(res.item, undoTickBody(res)).catch(() => {}) },
        })
      }
    } catch (err) { console.error('toggle failed', err) }
  }

  async function toggleStep(item, step, done) {
    // Sofort anzeigen, dann atomar auf dem Server (kein Konflikt mit anderen Schritten)
    queryClient.setQueryData(['items', Number(listId)], (old) => old && ({
      ...old,
      items: old.items.map((i) => (i.id === item.id
        ? { ...i, steps: (i.steps ?? []).map((st) => (st.id === step.id ? { ...st, done } : st)) }
        : i)),
    }))
    try {
      await api.post(`/items/${item.id}/steps/${step.id}`, { done })
    } catch (err) { console.error('step toggle failed', err) }
    invalidate()
  }

  // Gesprochen: Einkauf/Vorrat in mehrere Einträge zerlegen, To-do als Text ins Feld
  async function addSpoken(text) {
    if (isTodo || isNotes) {
      setNewItemName(text)
      inputRef.current?.focus()
      return
    }
    setNewItemName('')
    const parsed = await parseSpokenItems(text)
    const done = [] // für Rückgängig: { created } | { merged, before }
    for (const entry of parsed) {
      const open = freshItems().filter((i) => !i.checked)
      const dup = open.find((i) => isSimilarName(i.name, entry.name))
      try {
        if (dup) {
          const before = { quantity: dup.quantity ?? null, unit: dup.unit ?? null }
          const merged = mergeQuantity([dup.quantity, dup.unit].filter(Boolean).join(' '), [entry.quantity, entry.unit].filter(Boolean).join(' '))
          const res = await patchItem(dup, { quantity: merged, unit: null })
          if (res) done.push({ merged: res.item, before })
        } else {
          const body = { name: entry.name, clientId: newClientId() }
          if (entry.quantity) body.quantity = entry.quantity
          if (entry.unit) body.unit = entry.unit
          const r = await api.post(`/lists/${listId}/items`, body)
          done.push({ created: r.data.item })
        }
      } catch (err) { console.error('spoken item failed', err) }
    }
    invalidate()
    queryClient.invalidateQueries({ queryKey: ['history', Number(listId)] })
    if (!done.length) return
    setSnack({
      text: done.length === 1 ? t('todo.added_one') : t('todo.added_many', { count: done.length }),
      action: {
        label: t('todo.undo'),
        run: async () => {
          for (const d of done) {
            try {
              if (d.created) await api.delete(`/items/${d.created.id}`)
              else await patchItem(d.merged, d.before)
            } catch { /* schon geändert */ }
          }
          invalidate()
        },
      },
    })
  }

  async function deleteItem(item) {
    if (isTodo) {
      removeDeferred(item)
      setSnack({ text: t('todo.deleted'), action: { label: t('todo.undo'), run: () => undoDelete(item.id) } })
      return
    }
    try {
      await api.delete(`/items/${item.id}`)
      invalidate()
    } catch (err) { console.error('delete failed', err) }
  }

  async function restoreNote(item) {
    try {
      await patchItem(item, { checked: false })
    } catch (err) { console.error('restore failed', err) }
  }

  async function saveNote(item, name, content, iconKey) {
    try {
      await patchItem(item, { name, content, ...(iconKey ? { iconKey } : {}) })
    } catch (err) { console.error('saveNote failed', err) }
  }

  async function saveItem(item, patch, moveTo) {
    try {
      await patchItem(item, patch)
    } catch (err) { console.error('saveItem failed', err) }
    if (!moveTo) return
    try {
      await api.post(`/items/${item.id}/move`, { listId: moveTo.id })
      queryClient.invalidateQueries({ queryKey: ['items', moveTo.id] })
      setSnack({ text: t('todo.moved', { list: moveTo.name }) })
    } catch (err) {
      setSnack({ text: err.response?.data?.error || t('common.error', { msg: err.message }) })
    }
    invalidate()
  }

  async function importRecipe(ingredients) {
    try {
      for (const ing of ingredients) {
        const body = { name: ing.name, clientId: newClientId() }
        if (ing.quantity) body.quantity = String(ing.quantity)
        if (ing.unit) body.unit = ing.unit
        if (ing.iconKey) body.iconKey = ing.iconKey
        await api.post(`/lists/${listId}/items`, body)
      }
      invalidate()
    } catch (err) { console.error('importRecipe failed', err) }
  }

  // ── Listenmenü (v1.0.22) ────────────────────────────────────────────────
  const notify = !!listMeta?.notify
  const showPrices = isShopping && (listMeta?.showPrices ?? 1) !== 0 && listMeta?.showPrices !== false

  async function toggleNotify() {
    const next = !notify
    queryClient.setQueryData(['list', Number(listId)], (old) => old && { ...old, notify: next })
    try {
      await api.put(`/lists/${listId}/notify`, { enabled: next })
    } catch {
      queryClient.invalidateQueries({ queryKey: ['list', Number(listId)] })
    }
  }

  async function sendMessage(kind) {
    setShowMessage(false)
    try {
      await api.post(`/lists/${listId}/message`, { kind })
      setSnack({ text: kind === 'going' ? `${t('message.sent')} · ${t('message.going_hint')}` : t('message.sent') })
    } catch (err) {
      setSnack({ text: err.response?.status === 429 ? t('message.too_soon') : (err.response?.data?.error || t('common.error', { msg: err.message })) })
    }
  }

  async function togglePrices() {
    const next = !showPrices
    queryClient.setQueryData(['list', Number(listId)], (old) => old && { ...old, showPrices: next ? 1 : 0 })
    try {
      await api.patch(`/lists/${listId}`, { showPrices: next })
    } catch {
      queryClient.invalidateQueries({ queryKey: ['list', Number(listId)] })
    }
  }

  // Offene Einträge so gegliedert, wie die Liste gerade angezeigt wird
  function openSections() {
    if (groups) return groups.map((g) => ({ label: g.label, items: g.items }))
    return [{ items: activeItems }]
  }
  const lineOf = (item) => itemLine(item, {
    extra: showPrices && item.priceCents != null ? formatPrice(itemTotalCents(item), i18n.language) : null,
  })

  async function shareList() {
    if (!activeItems.length) { setSnack({ text: t('listmenu.nothing_open') }); return }
    const text = shareText(titleWithDate(listName, i18n.language), openSections(), { lineOf })
    if (navigator.share) {
      try { await navigator.share({ title: listName, text }); return } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(text)
      setSnack({ text: t('listmenu.copied') })
    } catch { setSnack({ text: t('common.error', { msg: 'clipboard' }) }) }
  }

  function printList() {
    if (!activeItems.length) { setSnack({ text: t('listmenu.nothing_open') }); return }
    const html = printHtml(titleWithDate(listName, i18n.language), openSections(), { lineOf, lang: i18n.language })
    const w = window.open('', '_blank')
    if (!w) return
    w.document.open()
    w.document.write(html)
    w.document.close()
    w.focus()
    setTimeout(() => { try { w.print() } catch { /* Fenster schon zu */ } }, 250)
  }

  async function saveTemplate(name) {
    const tplItems = activeItems.map((i) => ({
      name: i.name,
      quantity: i.quantity || null,
      unit: i.unit || null,
      details: typeof i.content === 'string' && !i.content.startsWith('{') ? i.content || null : null,
      category: i.category || null,
      iconKey: i.iconKey || null,
    }))
    try {
      await api.post(`/groups/${groupId}/templates`, { name, items: tplItems })
      queryClient.invalidateQueries({ queryKey: ['templates', Number(groupId)] })
      setShowSaveTpl(false)
      setSnack({ text: t('templates.saved', { name }) })
    } catch (err) {
      setSnack({ text: err.response?.data?.error || t('common.error', { msg: err.message }) })
    }
  }

  // Vorlage einfügen: gleiche offene Artikel werden zusammengeführt statt doppelt angelegt
  async function insertTemplate(tplItems) {
    let count = 0
    for (const ti of tplItems) {
      const dup = freshItems().find((i) => !i.checked && isSimilarName(i.name, ti.name))
      try {
        if (dup) {
          const add = [ti.quantity, ti.unit].filter(Boolean).join(' ')
          if (add) {
            const merged = mergeQuantity([dup.quantity, dup.unit].filter(Boolean).join(' '), add)
            await patchItem(dup, { quantity: merged, unit: null })
          }
        } else {
          const body = { name: ti.name, clientId: newClientId() }
          if (ti.quantity) body.quantity = ti.quantity
          if (ti.unit) body.unit = ti.unit
          if (ti.details) body.content = ti.details
          if (ti.iconKey) body.iconKey = ti.iconKey
          if (ti.category) body.category = ti.category
          await api.post(`/lists/${listId}/items`, body)
        }
        count++
      } catch (err) { console.error('template item failed', err) }
    }
    invalidate()
    queryClient.invalidateQueries({ queryKey: ['history', Number(listId)] })
    setShowTplPick(false)
    setSnack({ text: t('templates.added', { count }) })
  }

  function onPhotoChanged(updated) {
    queryClient.setQueryData(['items', Number(listId)], (old) => old && ({
      ...old,
      items: old.items.map((i) => (i.id === updated.id ? updated : i)),
    }))
  }

  async function saveListNote(content) {
    try {
      await api.put(`/lists/${listId}/notes/list`, { content })
      queryClient.setQueryData(['listNotes', Number(listId)], (old) => ({
        ...(old ?? { list: null, done: null }),
        list: content || null,
      }))
    } catch (err) { console.error('saveListNote failed', err) }
  }

  function toggleNote() {
    setNoteText(listNote ?? '')
    setNoteExpanded((v) => !v)
  }

  async function saveNoteEdit() {
    await saveListNote(noteText)
    setNoteExpanded(false)
  }

  function cancelNote() {
    setNoteText(listNote ?? '')
    setNoteExpanded(false)
  }

  async function saveCategoryOrder(newOrder) {
    setShowCatOrder(false)
    try {
      const merged = mergeCategoryOrder(settingsData?.settings?.categoryOrder, newOrder, validCategories)
      await api.patch(`/groups/${groupId}/settings`, { categoryOrder: merged })
      queryClient.invalidateQueries({ queryKey: ['groupSettings', Number(groupId)] })
    } catch (err) { console.error('saveCategoryOrder failed', err) }
  }

  // ── Barcode-Scan (nur Einkaufslisten) ──────────────────────────────────────
  const freshItems = () => queryClient.getQueryData(['items', Number(listId)])?.items ?? []

  async function scanProduct(code) {
    const known = freshItems().find((i) => i.barcode === code)
    if (known) return { name: known.name, iconKey: known.iconKey }
    const res = await lookupBarcode(groupId, code)
    if (res.found) return { name: res.name, iconKey: res.iconKey }
    const named = await new Promise((resolve) => setNamePrompt({ code, resolve }))
    if (!named) return null
    await saveBarcodeName(groupId, code, named.name, named.iconKey)
    return named
  }

  async function createScanned(product, code) {
    const body = { name: product.name, barcode: code }
    if (product.iconKey) { body.iconKey = product.iconKey; body.category = product.iconKey }
    const r = await api.post(`/lists/${listId}/items`, body)
    invalidate()
    return r.data.item
  }

  async function onScan(code, mode) {
    const product = await scanProduct(code)
    if (!product) return null
    const open = freshItems().filter((i) => !i.checked)
    const match = open.find((i) => i.barcode === code) ?? open.find((i) => isSimilarName(i.name, product.name))
    if (mode === 'check') {
      if (match) {
        await patchItem(match, { checked: true })
        return { text: t('scan.checked', { name: match.name }) }
      }
      return {
        text: t('scan.not_on_list', { name: product.name }),
        ok: false,
        action: {
          label: t('scan.add_and_check'),
          run: async () => {
            const created = await createScanned(product, code)
            await api.patch(`/items/${created.id}`, { checked: true, baseUpdatedAt: created.updatedAt })
            invalidate()
          },
        },
      }
    }
    // Hinzufügen: steht es schon drauf, Menge um 1 erhöhen (Duplikat-Logik wie beim Tippen)
    if (match) {
      const merged = mergeQuantity([match.quantity, match.unit].filter(Boolean).join(' '), '1')
      await patchItem(match, { quantity: merged, unit: null })
      return { text: t('scan.added_more', { name: match.name, qty: merged }) }
    }
    const created = await createScanned(product, code)
    return { text: t('scan.added', { name: created.name }) }
  }

  // Verlaufs-Chips: was nicht schon offen auf der Liste steht, höchstens 8
  const historyChips = (isShopping && historySuggestionsEnabled() && (historyData?.known ?? 0) >= 5)
    ? (historyData?.suggestions ?? [])
        .filter((s) => !items.some((i) => !i.checked && isSimilarName(i.name, s.name)))
        .slice(0, 8)
    : []
  const showHistory = inputFocused && !newItemName && historyChips.length > 0

  function pickHistory(s) {
    const extra = s.iconKey ? { iconKey: s.iconKey, category: s.category || undefined } : {}
    createItem(s.name, s.quantity, s.unit, extra)
  }

  const isCheckedItem = (i) => !!i.checked
  // Aktive Items nach position, dann id — neue & wiederhergestellte Items bekommen
  // serverseitig MAX(position)+1 und landen so unten. Explizit sortieren, damit auch
  // per SSE (ohne Refetch) hereinkommende Updates sofort korrekt einsortiert werden.
  // Einkauf: dringende Artikel stehen oben (auch innerhalb der Gruppen).
  const urgentFirst = (a, b) => (b.priority === 'A') - (a.priority === 'A')
  const activeItems = items
    .filter((i) => !isCheckedItem(i))
    .sort(sortAz ? compareByName : sortDue ? compareByDue : (a, b) => (a.position - b.position) || (a.id - b.id))
    .sort(isShopping ? urgentFirst : () => 0)
  // Abgehakte Items: zuletzt Abgehaktes oben (checkedAt absteigend); fehlender
  // Zeitstempel sortiert nach unten. Array.sort ist stabil → bei gleichem checkedAt
  // bleibt die Server-Reihenfolge (position, id) erhalten.
  const doneItems = items
    .filter(isCheckedItem)
    .sort((a, b) => (b.checkedAt || '').localeCompare(a.checkedAt || ''))

  // Build grouped sections for active items
  function buildGroups() {
    if (canGroupByCategory && groupByCategory) {
      const groups = []
      const usedIds = new Set()
      for (const key of categoryOrder) {
        const its = activeItems.filter((i) => (i.iconKey || (isNotes ? 'other_todo' : 'other')) === key)
        its.forEach((i) => usedIds.add(i.id))
        if (its.length) groups.push({ key: `cat-${key}`, label: `${CATEGORY_ICONS[key] ?? '📦'} ${t('items.cat_' + key)}`, items: its })
      }
      const rest = activeItems.filter((i) => !usedIds.has(i.id))
      if (rest.length) groups.push({ key: 'cat-rest', label: `📦 ${t('items.cat_other')}`, items: rest })
      return groups
    }
    if (canGroupByStore && groupByStore) {
      const groups = []
      const usedIds = new Set()
      for (const s of activeStores) {
        const its = activeItems.filter((i) => i.storeId === s.storeId)
        its.forEach((i) => usedIds.add(i.id))
        if (its.length) groups.push({ key: `store-${s.storeId}`, label: s.customName || s.storeName, items: its })
      }
      const rest = activeItems.filter((i) => !usedIds.has(i.id))
      if (rest.length) groups.push({ key: 'store-none', label: t('items.no_store'), items: rest })
      return groups
    }
    if (isTodo && groupByPriority) {
      const groups = []
      const usedIds = new Set()
      for (const p of ['A', 'B', 'C']) {
        const its = activeItems.filter((i) => i.priority === p)
        its.forEach((i) => usedIds.add(i.id))
        if (its.length) groups.push({ key: `prio-${p}`, label: t('items.priority_header', { p }), items: its })
      }
      const rest = activeItems.filter((i) => !usedIds.has(i.id))
      if (rest.length) groups.push({ key: 'prio-none', label: '—', items: rest })
      return groups
    }
    return null
  }
  const groups = buildGroups()

  const addPlaceholder = isNotes
    ? t('items.add_note')
    : isTodo ? t('items.add_task') : t('items.add_article')
  const emptyText = isNotes
    ? t('items.empty_notes')
    : isTodo ? t('items.empty_todo') : t('items.empty_shopping')
  const emptyHint = isNotes
    ? t('items.empty_hint_notes')
    : isTodo ? t('items.empty_hint_todo') : t('items.empty_hint_shopping')

  const renderRow = (item, done = false) => (
    <ItemRow
      key={item.id}
      item={item}
      stores={stores}
      members={members}
      listType={listType}
      onToggle={() => toggleItem(item)}
      onDelete={() => deleteItem(item)}
      onClick={() => setOpenItem(item)}
      onStepToggle={(step, d) => toggleStep(item, step, d)}
      onPhoto={() => setViewPhoto(item)}
      onPlan={(day) => saveItem(item, planBody(item, day))}
      priceText={showPrices && item.priceCents != null ? formatPrice(itemTotalCents(item), i18n.language) : null}
      done={done}
    />
  )

  const renderNote = (item) => (
    <button
      key={item.id}
      onClick={() => setOpenNote(item)}
      className="flex items-start w-full bg-yellow-50 border border-yellow-200 rounded-xl p-3 gap-3 text-left hover:bg-yellow-100 transition-colors"
    >
      <StickyNote size={18} color="#ca8a04" className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <div className="font-medium text-gray-800 text-sm">{item.name}</div>
        {item.createdAt && (
          <div className="text-xs text-gray-400 mt-0.5">
            {new Date(item.createdAt).toLocaleDateString()}
          </div>
        )}
      </div>
    </button>
  )

  const totalCents = showPrices ? openTotalCents(items) : null
  function dismissPriceHint() {
    localStorage.setItem('merkio.priceHintSeen', '1')
    setPriceHintSeen(true)
  }

  const listMenu = (light) => (
    <ListMenu
      light={light}
      isShopping={isShopping}
      notify={notify}
      showPrices={showPrices}
      onNotify={toggleNotify}
      onMessage={() => setShowMessage(true)}
      onShare={shareList}
      onPrint={printList}
      onSaveTemplate={() => {
        if (!activeItems.length) { setSnack({ text: t('listmenu.nothing_open') }); return }
        setShowSaveTpl(true)
      }}
      onTogglePrices={togglePrices}
      onInsertTemplate={() => setShowTplPick(true)}
    />
  )

  const toggleBtn = (active, onClick, Icon, label) => (
    <button
      onClick={onClick}
      title={label}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors"
      style={active
        ? { backgroundColor: YELLOW, color: BLUE, borderColor: YELLOW }
        : { color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
    >
      <Icon size={14} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  )

  return (
    <div className="flex flex-col h-full">
      {/* Desktop top bar */}
      <div
        className="hidden min-[900px]:flex items-center px-4 h-14 shrink-0 gap-2"
        style={{ backgroundColor: BLUE }}
      >
        <button onClick={() => navigate(`/groups/${groupId}/lists`)} className="text-white shrink-0" aria-label={t('common.back')}>
          <ArrowLeft size={22} />
        </button>
        <span className="text-white font-semibold text-base truncate min-w-0 flex-1">{listName}</span>
        {!isNotes && (
          <button onClick={toggleNote} title={t('items.note')} className="shrink-0 p-1">
            <StickyNote size={20} color={listNote?.trim() ? YELLOW : 'white'} />
          </button>
        )}
        {listMenu(true)}
      </div>

      {/* Mobile sub-header with list name */}
      <div className="min-[900px]:hidden flex items-center px-4 py-2 bg-blue-50 border-b border-blue-100 gap-2">
        <button onClick={() => navigate(`/groups/${groupId}/lists`)} className="text-blue-800 shrink-0" aria-label={t('common.back')}>
          <ArrowLeft size={18} />
        </button>
        <span className="font-medium text-sm text-blue-900 truncate min-w-0 flex-1">{listName}</span>
        {!isNotes && (
          <button onClick={toggleNote} title={t('items.note')} className="shrink-0 p-1 text-blue-800">
            <StickyNote size={18} color={listNote?.trim() ? '#ca8a04' : undefined} />
          </button>
        )}
        {listMenu(false)}
      </div>

      {/* Add input */}
      <div className="px-3 sm:px-4 py-3 bg-white border-b border-gray-100 flex gap-1.5 sm:gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            type="text"
            placeholder={addPlaceholder}
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            onFocus={() => { setInputFocused(true); if (suggestions.length) setShowSug(true) }}
            onBlur={() => { setInputFocused(false); setTimeout(() => setShowSug(false), 150) }}
            className="w-full border border-gray-200 rounded-lg pl-4 pr-10 py-2 text-sm focus:outline-none focus:border-blue-400"
          />
          {!isNotes && (
            <MicButton
              hidden={!!newItemName}
              onPartial={setNewItemName}
              onFinal={addSpoken}
              onError={(text) => setSnack({ text })}
            />
          )}
          {showSug && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onMouseDown={(e) => { e.preventDefault(); pickSuggestion(s) }}
                  className="block w-full text-left px-4 py-2 text-sm hover:bg-blue-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Barcode-Scan (shopping only) */}
        {!isNotes && !isTodo && (
          <button
            onClick={() => setScanOpen(true)}
            title={t('scan.title')}
            aria-label={t('scan.title')}
            className="px-2.5 sm:px-3 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
          >
            <ScanLine size={18} />
          </button>
        )}

        {/* Recipe import (shopping only) */}
        {!isNotes && !isTodo && (
          <button
            onClick={() => setShowRecipe(true)}
            title={t('items.import_recipe')}
            className="px-2.5 sm:px-3 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
          >
            <UtensilsCrossed size={18} />
          </button>
        )}

        {/* Vorlage einfügen (shopping only) */}
        {isShopping && (
          <button
            onClick={() => setShowTplPick(true)}
            title={t('templates.insert')}
            aria-label={t('templates.insert')}
            className="hidden sm:block px-3 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
          >
            <ClipboardList size={18} />
          </button>
        )}

        <button
          onClick={() => addItem()}
          disabled={!newItemName.trim()}
          title={addPlaceholder.replace(/\s*…$/, '')}
          aria-label={addPlaceholder.replace(/\s*…$/, '')}
          className="px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40 transition-opacity"
          style={{ backgroundColor: BLUE }}
        >
          <Plus size={18} />
        </button>
      </div>

      {/* To-do: erkannter Termin als Chip, ✕ = Text wörtlich nehmen */}
      {isTodo && parsedTask?.found && (
        <div className="px-4 pb-2 -mt-1 bg-white border-b border-gray-100">
          <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-blue-50 text-blue-800">
            📅 {formatDue(parsedTask.dueDate, parsedTask.dueTime, t, i18n.language)}
            {parsedTask.recurrence && <> · ↻ {recurrenceLabel(parsedTask.recurrence, t, i18n.language)}</>}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setParseDismissed(true)}
              title={t('todo.not_recognized')}
              aria-label={t('todo.not_recognized')}
              className="ml-0.5 text-blue-400 hover:text-blue-700"
            >
              ✕
            </button>
          </span>
        </div>
      )}

      {showHistory && <HistoryChips suggestions={historyChips} onPick={pickHistory} />}

      {/* Grouping toolbar */}
      {(canGroupByStore || canGroupByCategory || isTodo) && (
        <div className="px-4 py-2 bg-white border-b border-gray-100 flex gap-2 items-center">
          {canGroupByStore && toggleBtn(groupByStore, () => { setGroupByStore((v) => !v); setGroupByCategory(false) }, Store, t('items.group_by_store'))}
          {canGroupByCategory && toggleBtn(groupByCategory, () => { setGroupByCategory((v) => !v); setGroupByStore(false); setGroupByPriority(false) }, LayoutList, t('items.group_by_category'))}
          {isTodo && toggleBtn(groupByPriority, () => { setGroupByPriority((v) => !v); setGroupByCategory(false) }, Flag, t('items.group_by_priority'))}
          {toggleBtn(sortAz, () => toggleSort('az'), ArrowDownAZ, t('items.sort_az'))}
          {isTodo && toggleBtn(sortDue, () => toggleSort('due'), CalendarClock, t('todo.sort_due'))}
          {groupByCategory && (
            <button
              onClick={() => setShowCatOrder(true)}
              title={t('items.category_order_title')}
              className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors"
              style={{ color: 'var(--pill-fg)', borderColor: 'var(--pill-border)' }}
            >
              <Pencil size={14} />
              <span className="hidden sm:inline">{t('items.category_order_edit')}</span>
            </button>
          )}
        </div>
      )}

      {/* Shared group note (visible to all members) */}
      {!isNotes && noteExpanded && (
        <div className="px-4 py-3 bg-yellow-50 border-b border-yellow-200 space-y-2">
          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={t('items.note_placeholder')}
            rows={3}
            autoFocus
            className="w-full border border-yellow-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-yellow-400 resize-y"
          />
          <div className="flex justify-end gap-2">
            <button onClick={cancelNote} className="px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-gray-100">
              {t('common.cancel')}
            </button>
            <button onClick={saveNoteEdit} className="px-4 py-1.5 text-sm font-semibold text-white rounded-lg" style={{ backgroundColor: BLUE }}>
              {t('common.save')}
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
        {isLoading && <div className="text-center py-16 text-gray-400">{t('common.loading')}</div>}
        {!isLoading && error && (
          <div className="text-center py-16 text-red-500">{t('common.error', { msg: error.message })}</div>
        )}

        {!isLoading && !error && items.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <p className="text-lg font-medium">{emptyText}</p>
            <p className="text-sm mt-1">{emptyHint}</p>
          </div>
        )}

        {/* Notes view */}
        {isNotes && (
          <>
            {groups
              ? groups.map((g) => (
                  <div key={g.key} className="space-y-1.5">
                    <div className="flex items-center gap-2 pt-2 pb-0.5">
                      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{g.label}</span>
                      <span className="text-xs text-gray-400">({g.items.length})</span>
                    </div>
                    {g.items.map(renderNote)}
                  </div>
                ))
              : activeItems.map(renderNote)}

            {doneItems.length > 0 && (
              <>
                <div className="text-xs text-gray-400 font-medium pt-2">
                  {t('items.notes_deleted_header', { count: doneItems.length })}
                </div>
                {doneItems.map((item) => (
                  <div key={item.id} className="flex items-center bg-gray-50 border border-gray-200 rounded-xl p-3 gap-3 opacity-60">
                    <StickyNote size={18} color="#9ca3af" className="shrink-0" />
                    <span className="text-sm text-gray-500 flex-1 truncate">{item.name}</span>
                    <button onClick={() => restoreNote(item)} className="text-blue-600 text-xs font-medium px-2 py-1 rounded hover:bg-blue-50">
                      {t('items.restore')}
                    </button>
                    <button onClick={() => deleteItem(item)} className="text-red-500 p-1 rounded hover:bg-red-50">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}

        {/* Shopping / Todo view */}
        {!isNotes && (
          <>
            {groups
              ? groups.map((g) => (
                  <div key={g.key} className="space-y-1.5">
                    <div className="flex items-center gap-2 pt-2 pb-0.5">
                      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{g.label}</span>
                      <span className="text-xs text-gray-400">({g.items.length})</span>
                    </div>
                    {g.items.map((item) => renderRow(item))}
                  </div>
                ))
              : activeItems.map((item) => renderRow(item))}

            {doneItems.length > 0 && (
              <>
                <div className="text-xs text-gray-400 font-medium pt-2">
                  {t('items.done_header', { count: doneItems.length })}
                </div>
                {doneItems.map((item) => renderRow(item, true))}
              </>
            )}
          </>
        )}
      </div>

      {/* Preise: Summe erst, wenn ein Preis da ist; einmaliger Hinweis statt Startdialog */}
      {totalCents != null && (
        <div className="px-4 py-2 bg-white border-t border-gray-100 flex items-center gap-3 shrink-0">
          {!priceHintSeen && (
            <span className="text-xs text-gray-400 flex-1 flex items-center gap-1">
              {t('prices.hint')}
              <button onClick={dismissPriceHint} aria-label={t('common.close')} className="text-gray-400 hover:text-gray-600"><X size={14} /></button>
            </span>
          )}
          <span className="ml-auto text-sm font-semibold text-gray-700">
            {t('prices.total', { amount: formatPrice(totalCents, i18n.language) })}
          </span>
        </div>
      )}

      {/* Note editor overlay */}
      {openNote && (
        <NoteEditor
          item={openNote}
          onClose={() => setOpenNote(null)}
          onSave={(name, content, iconKey) => { saveNote(openNote, name, content, iconKey); setOpenNote(null) }}
          onDelete={() => { toggleItem(openNote); setOpenNote(null) }}
        />
      )}

      {/* Item detail editor (shopping/todo) */}
      {openItem && (
        <ItemDetailModal
          item={openItem}
          stores={storesEnabled ? activeStores : []}
          members={members}
          listType={listType}
          showPrices={showPrices}
          onPhotoChanged={onPhotoChanged}
          onClose={() => setOpenItem(null)}
          onSave={(patch, moveTo) => { saveItem(openItem, patch, moveTo); setOpenItem(null) }}
          onDelete={() => { deleteItem(openItem); setOpenItem(null) }}
        />
      )}

      {/* Recipe import dialog */}
      {showRecipe && (
        <RecipeDialog
          groupId={groupId}
          listId={listId}
          onClose={() => setShowRecipe(false)}
          onImport={importRecipe}
          onNoteUpdate={saveListNote}
        />
      )}

      {scanOpen && (
        <BarcodeScanner
          modes={[['add', t('scan.mode_add')], ['check', t('scan.mode_check')]]}
          mode={scanMode}
          onModeChange={setScanMode}
          onCode={onScan}
          paused={!!namePrompt}
          onClose={() => setScanOpen(false)}
        />
      )}
      {namePrompt && (
        <ScanNameDialog code={namePrompt.code} onDone={(v) => { namePrompt.resolve(v); setNamePrompt(null) }} />
      )}

      {/* Kategorie-Reihenfolge bearbeiten */}
      {showCatOrder && (
        <CategoryOrderDialog
          order={categoryOrder}
          onClose={() => setShowCatOrder(false)}
          onSave={saveCategoryOrder}
        />
      )}

      {showMessage && <MessageDialog onSend={sendMessage} onClose={() => setShowMessage(false)} />}
      {showSaveTpl && (
        <SaveTemplateDialog count={activeItems.length} onSave={saveTemplate} onClose={() => setShowSaveTpl(false)} />
      )}
      {showTplPick && (
        <TemplatePickDialog groupId={groupId} onInsert={insertTemplate} onClose={() => setShowTplPick(false)} />
      )}
      {viewPhoto && <PhotoViewer item={viewPhoto} onClose={() => setViewPhoto(null)} />}

      <Snackbar message={snack} onClose={closeSnack} />

      {/* Duplikat-Hinweis */}
      {dupPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="bg-white rounded-2xl p-6 w-80 shadow-xl space-y-4">
            <h3 className="font-semibold text-gray-800">{t('items.dup_title')}</h3>
            <p className="text-sm text-gray-500">
              {t('items.dup_message', { name: dupPrompt.existing.name })}
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={confirmMerge}
                className="w-full px-4 py-2 rounded-lg text-sm font-semibold text-white"
                style={{ backgroundColor: BLUE }}
              >
                {t('items.dup_merge')}
              </button>
              <button
                onClick={addDupAsNew}
                className="w-full px-4 py-2 rounded-lg text-sm text-gray-700 border border-gray-300"
              >
                {t('items.dup_add_new')}
              </button>
              <button
                onClick={() => {
                  const restore = [dupPrompt.name, dupPrompt.quantity, dupPrompt.unit].filter(Boolean).join(' ')
                  setDupPrompt(null)
                  setNewItemName(restore)
                }}
                className="w-full px-4 py-2 text-sm text-gray-500"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
