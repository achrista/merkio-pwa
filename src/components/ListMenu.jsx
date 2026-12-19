import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MoreVertical, Bell, MessageCircle, Share2, Printer, BookmarkPlus, Tag, Check, ClipboardList } from 'lucide-react'

/**
 * Listenmenü (v1.0.22): Benachrichtigung, Nachricht an die Gruppe, Teilen, Drucken,
 * Vorlage speichern, Preise ein-/ausblenden. Nichts davon ist dauerhaft sichtbar.
 */
export default function ListMenu({ isShopping, notify, showPrices, onNotify, onMessage, onShare, onPrint, onSaveTemplate, onInsertTemplate, onTogglePrices, light }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const entry = (Icon, label, onClick, checked) => (
    <button
      role="menuitem"
      onClick={() => { setOpen(false); onClick() }}
      className="flex items-center gap-3 w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
    >
      <Icon size={16} className="text-gray-500 shrink-0" />
      <span className="flex-1">{label}</span>
      {checked !== undefined && (
        <span className="w-4 h-4 shrink-0">{checked && <Check size={16} color="#0050AA" />}</span>
      )}
    </button>
  )

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        title={t('listmenu.title')}
        aria-label={t('listmenu.title')}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`p-1 rounded ${light ? 'text-white' : 'text-blue-800'}`}
      >
        <MoreVertical size={light ? 22 : 18} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1 z-40 w-72 bg-white rounded-xl shadow-xl border border-gray-100 py-1">
          {/* Auf schmalen Geräten steht "Vorlage einfügen" hier statt neben dem Eingabefeld */}
          {isShopping && onInsertTemplate && <div className="sm:hidden">{entry(ClipboardList, t('templates.insert'), onInsertTemplate)}</div>}
          {entry(Bell, t('listmenu.notify'), onNotify, notify)}
          {isShopping && entry(MessageCircle, t('listmenu.message'), onMessage)}
          {entry(Share2, t('listmenu.share_text'), onShare)}
          {entry(Printer, t('listmenu.print'), onPrint)}
          {isShopping && entry(BookmarkPlus, t('listmenu.save_template'), onSaveTemplate)}
          {isShopping && entry(Tag, showPrices ? t('listmenu.hide_prices') : t('listmenu.show_prices'), onTogglePrices)}
        </div>
      )}
    </div>
  )
}
