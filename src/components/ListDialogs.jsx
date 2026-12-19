import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { X, ShoppingCart, CheckCircle2, Eye } from 'lucide-react'
import api from '../api/client'

const BLUE = '#0050AA'

function Frame({ title, onClose, children, footer }) {
  const { t } = useTranslation()
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-5 py-3 border-b border-gray-100 gap-2">
          <span className="flex-1 font-semibold text-gray-800 truncate">{title}</span>
          <button onClick={onClose} className="text-gray-500" aria-label={t('common.cancel')}><X size={20} /></button>
        </div>
        <div className="px-5 py-4 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-3">{footer}</div>}
      </div>
    </div>
  )
}

/** Kurznachricht an die Gruppe: drei feste Texte, kein Chat. */
export function MessageDialog({ onSend, onClose }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const kinds = [['going', ShoppingCart], ['done', CheckCircle2], ['look', Eye]]
  return (
    <Frame title={t('message.title')} onClose={onClose}>
      <div className="space-y-2">
        {kinds.map(([kind, Icon]) => (
          <button
            key={kind}
            disabled={busy}
            onClick={async () => { setBusy(true); await onSend(kind) }}
            className="flex items-center gap-3 w-full text-left px-4 py-3 rounded-xl border text-sm hover:bg-blue-50 disabled:opacity-50"
            style={{ borderColor: 'var(--pill-border)' }}
          >
            <Icon size={18} color={BLUE} className="shrink-0" />
            <span className="text-gray-800">{t(`message.${kind}`)}</span>
          </button>
        ))}
        <p className="text-xs text-gray-400 pt-1">{t('message.going_hint')}</p>
      </div>
    </Frame>
  )
}

/** Offene Artikel unter einem Namen als Vorlage der Gruppe speichern. */
export function SaveTemplateDialog({ count, onSave, onClose }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e?.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    await onSave(name.trim())
    setBusy(false)
  }
  return (
    <Frame
      title={t('templates.save_title')}
      onClose={onClose}
      footer={<>
        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600">{t('common.cancel')}</button>
        <button onClick={submit} disabled={!name.trim() || busy} className="px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: BLUE }}>
          {t('common.save')}
        </button>
      </>}
    >
      <form onSubmit={submit} className="space-y-2">
        <input
          autoFocus
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('templates.name_placeholder')}
          className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-blue-500"
        />
        <p className="text-xs text-gray-500">{t('templates.save_hint', { count })}</p>
      </form>
    </Frame>
  )
}

/**
 * Vorlage einfügen: erst wählen, dann die Artikel wie beim Rezept-Import – alles angehakt,
 * einzeln abwählbar. Doppelte zählt der Aufrufer zusammen.
 */
export function TemplatePickDialog({ groupId, onInsert, onClose }) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState(null)
  const [selected, setSelected] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ['templates', Number(groupId)],
    queryFn: () => api.get(`/groups/${groupId}/templates`).then((r) => r.data.templates),
  })
  const templates = data ?? []

  function choose(tpl) {
    setChosen(tpl)
    setSelected(new Set(tpl.items.map((_, i) => i)))
  }
  function toggle(i) {
    const next = new Set(selected)
    if (next.has(i)) next.delete(i)
    else next.add(i)
    setSelected(next)
  }

  if (!chosen) {
    return (
      <Frame title={t('templates.pick_title')} onClose={onClose}>
        {isLoading && <p className="text-sm text-gray-400">{t('common.loading')}</p>}
        {!isLoading && templates.length === 0 && <p className="text-sm text-gray-500">{t('templates.none')}</p>}
        <div className="space-y-2">
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => choose(tpl)}
              className="flex items-center w-full text-left px-4 py-3 rounded-xl border hover:bg-blue-50"
              style={{ borderColor: 'var(--pill-border)' }}
            >
              <span className="flex-1 text-sm font-medium text-gray-800">{tpl.name}</span>
              <span className="text-xs text-gray-400">{t('templates.item_count', { count: tpl.items.length })}</span>
            </button>
          ))}
        </div>
      </Frame>
    )
  }

  return (
    <Frame
      title={chosen.name}
      onClose={onClose}
      footer={<>
        <button onClick={() => setChosen(null)} className="px-4 py-2 text-sm text-gray-600">{t('common.back')}</button>
        <button
          disabled={!selected.size || busy}
          onClick={async () => { setBusy(true); await onInsert(chosen.items.filter((_, i) => selected.has(i))) }}
          className="px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
          style={{ backgroundColor: BLUE }}
        >
          {t('items.add_count', { count: selected.size })}
        </button>
      </>}
    >
      <div className="space-y-1">
        {chosen.items.map((item, i) => (
          <label key={i} className="flex items-start gap-3 py-1.5 cursor-pointer">
            <input type="checkbox" checked={selected.has(i)} onChange={() => toggle(i)} className="mt-0.5" style={{ accentColor: BLUE }} />
            <span className="text-sm text-gray-800">
              {item.name}
              {(item.quantity || item.unit) && <span className="text-gray-400 ml-1.5">{[item.quantity, item.unit].filter(Boolean).join(' ')}</span>}
              {item.details && <span className="block text-xs text-gray-400">{item.details}</span>}
            </span>
          </label>
        ))}
      </div>
    </Frame>
  )
}

/** Hinweis beim Anlegen einer Liste, deren Name wie ein Artikel aussieht ("Milch"). */
export function ItemOrListDialog({ name, listName, onAddItem, onCreateList, onClose }) {
  const { t } = useTranslation()
  return (
    <Frame title={t('lists.item_hint_title')} onClose={onClose}>
      <p className="text-sm text-gray-600 mb-4">{t('lists.item_hint_text', { name, list: listName })}</p>
      <div className="flex flex-col gap-2">
        <button onClick={onAddItem} className="w-full px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ backgroundColor: BLUE }}>
          {t('lists.item_hint_add')}
        </button>
        <button onClick={onCreateList} className="w-full px-4 py-2 rounded-lg text-sm text-gray-700 border border-gray-300">
          {t('lists.item_hint_create')}
        </button>
      </div>
    </Frame>
  )
}
