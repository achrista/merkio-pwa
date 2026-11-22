import { useTranslation } from 'react-i18next'

const BLUE = '#0050AA'

/** Einfache Rückfrage (statt window.confirm, das im PWA-Vollbild hässlich aussieht). */
export default function ConfirmDialog({ title, message, confirmLabel, danger, onConfirm, onCancel }) {
  const { t } = useTranslation()
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4">
      <div className="bg-white rounded-2xl p-6 w-80 shadow-xl space-y-4">
        <h3 className="font-semibold text-gray-800">{title}</h3>
        {message && <p className="text-sm text-gray-500">{message}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onCancel} className="px-3 py-1.5 text-sm text-gray-600 rounded-lg hover:bg-gray-100">{t('common.cancel')}</button>
          <button
            onClick={onConfirm}
            className="px-4 py-1.5 text-sm font-semibold text-white rounded-lg"
            style={{ backgroundColor: danger ? '#DC2626' : BLUE }}
          >
            {confirmLabel ?? t('common.ok')}
          </button>
        </div>
      </div>
    </div>
  )
}
