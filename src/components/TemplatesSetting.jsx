import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2, X, Plus, ListChecks } from 'lucide-react'
import api from '../api/client'

const BLUE = '#0050AA'

/** Einstellungen: Vorlagen einer Gruppe umbenennen, bearbeiten, löschen. */
function GroupTemplates({ group, showGroupName }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(null) // Vorlage, deren Artikel bearbeitet werden
  const [renaming, setRenaming] = useState(null) // { id, name }
  const key = ['templates', Number(group.id)]
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => api.get(`/groups/${group.id}/templates`).then((r) => r.data.templates),
  })
  const templates = data ?? []
  const refresh = () => queryClient.invalidateQueries({ queryKey: key })

  async function rename() {
    const name = renaming.name.trim()
    if (name) {
      try { await api.patch(`/templates/${renaming.id}`, { name }) } catch (err) { console.error('rename template failed', err) }
      refresh()
    }
    setRenaming(null)
  }

  async function remove(tpl) {
    if (!window.confirm(t('templates.delete_confirm', { name: tpl.name }))) return
    try { await api.delete(`/templates/${tpl.id}`) } catch (err) { console.error('delete template failed', err) }
    refresh()
  }

  if (!templates.length) return null
  return (
    <div className="border-t border-gray-100 first:border-t-0">
      {showGroupName && <div className="px-4 pt-2 text-xs text-gray-400">{group.name}</div>}
      {templates.map((tpl) => (
        <div key={tpl.id} className="flex items-center gap-2 px-4 py-2">
          {renaming?.id === tpl.id ? (
            <input
              autoFocus
              value={renaming.name}
              maxLength={100}
              onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRenaming(null) }}
              onBlur={rename}
              className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
            />
          ) : (
            <span className="flex-1 min-w-0">
              <span className="block text-sm text-gray-800 truncate">{tpl.name}</span>
              <span className="block text-xs text-gray-400">{t('templates.item_count', { count: tpl.items.length })}</span>
            </span>
          )}
          <button onClick={() => setEditing(tpl)} title={t('templates.edit_items')} aria-label={t('templates.edit_items')} className="p-1.5 text-gray-500 hover:text-gray-800"><ListChecks size={16} /></button>
          <button onClick={() => setRenaming({ id: tpl.id, name: tpl.name })} title={t('templates.rename')} aria-label={t('templates.rename')} className="p-1.5 text-gray-500 hover:text-gray-800"><Pencil size={16} /></button>
          <button onClick={() => remove(tpl)} title={t('common.delete')} aria-label={t('common.delete')} className="p-1.5 text-red-400 hover:text-red-600"><Trash2 size={16} /></button>
        </div>
      ))}
      {editing && <TemplateItemsDialog template={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }} />}
    </div>
  )
}

function TemplateItemsDialog({ template, onClose, onSaved }) {
  const { t } = useTranslation()
  const [rows, setRows] = useState(() => template.items.map((i) => ({
    ...i,
    qty: [i.quantity, i.unit].filter(Boolean).join(' '),
  })))
  const [busy, setBusy] = useState(false)

  const update = (idx, patch) => setRows(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  async function save() {
    setBusy(true)
    const items = rows
      .filter((r) => r.name.trim())
      .map((r) => {
        // Unveränderte Menge behält ihre Aufteilung; geänderte wird als Ganzes gespeichert
        const unchanged = r.qty.trim() === [r.quantity, r.unit].filter(Boolean).join(' ')
        return {
          name: r.name.trim(),
          quantity: unchanged ? r.quantity ?? null : r.qty.trim() || null,
          unit: unchanged ? r.unit ?? null : null,
          details: r.details?.trim() || null,
          category: r.category ?? null,
          iconKey: r.iconKey ?? null,
        }
      })
    try {
      await api.patch(`/templates/${template.id}`, { items })
      onSaved()
    } catch (err) {
      console.error('save template items failed', err)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-5 pt-5 pb-3">
          <h2 className="text-lg font-semibold flex-1 truncate">{template.name}</h2>
          <button onClick={onClose} aria-label={t('common.close')} className="text-gray-400"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 space-y-2">
          {rows.map((r, idx) => (
            <div key={idx} className="flex gap-2 items-start">
              <div className="flex-1 space-y-1">
                <div className="flex gap-2">
                  <input value={r.name} maxLength={255} onChange={(e) => update(idx, { name: e.target.value })} className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                  <input value={r.qty} maxLength={50} onChange={(e) => update(idx, { qty: e.target.value })} placeholder={t('items.quantity_placeholder')} className="w-24 border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                </div>
                <input value={r.details ?? ''} maxLength={120} onChange={(e) => update(idx, { details: e.target.value })} placeholder={t('item.details_placeholder')} className="w-full border border-gray-200 rounded-lg px-3 py-1 text-xs text-gray-600" />
              </div>
              <button onClick={() => setRows(rows.filter((_, i) => i !== idx))} aria-label={t('common.remove')} className="p-1.5 text-red-400"><Trash2 size={16} /></button>
            </div>
          ))}
          <button onClick={() => setRows([...rows, { name: '', qty: '', details: '' }])} className="flex items-center gap-1.5 text-sm py-2" style={{ color: BLUE }}>
            <Plus size={16} />{t('templates.add_item')}
          </button>
        </div>
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600">{t('common.cancel')}</button>
          <button onClick={save} disabled={busy} className="px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: BLUE }}>{t('common.save')}</button>
        </div>
      </div>
    </div>
  )
}

export default function TemplatesSetting({ groups }) {
  const { t } = useTranslation()
  const active = groups.filter((g) => g.role !== 'pending')
  return (
    <>
      <div className="px-4 py-2 text-xs text-gray-400">{t('templates.manage_hint')}</div>
      {active.map((g) => <GroupTemplates key={g.id} group={g} showGroupName={active.length > 1} />)}
    </>
  )
}
