import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'

const BLUE = '#0050AA'
const CHECK_EVERY_MS = 60 * 60 * 1000

/**
 * Neue Version der Web-App (v1.0.22: registerType "prompt"): Der neue Service Worker
 * wartet, bis hier „Neu laden“ getippt wird – von selbst neu zu laden könnte eine Notiz
 * kosten, die gerade geschrieben wird.
 *
 * Eine installierte App bleibt oft tagelang offen und fragt dann nie nach Neuem;
 * deshalb wird stündlich und beim Zurückkehren ins Fenster nachgesehen.
 */
export default function UpdateBanner() {
  const { t } = useTranslation()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => { if (navigator.onLine !== false) registration.update().catch(() => {}) }
      setInterval(check, CHECK_EVERY_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })

  // Schon wartender Worker aus einer früheren Sitzung → Hinweis sofort
  useEffect(() => {
    navigator.serviceWorker?.getRegistration?.().then((r) => { if (r?.waiting && navigator.serviceWorker.controller) setNeedRefresh(true) }).catch(() => {})
  }, [setNeedRefresh])

  if (!needRefresh) return null
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-3 pl-4 pr-2 py-2 rounded-xl shadow-lg text-sm text-white max-w-[92vw]" style={{ backgroundColor: '#323232' }}>
      <span>{t('common.update_ready')}</span>
      <button
        onClick={() => updateServiceWorker(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap"
        style={{ backgroundColor: '#FFF000', color: BLUE }}
      >
        <RefreshCw size={14} />
        {t('common.reload')}
      </button>
      <button onClick={() => setNeedRefresh(false)} aria-label={t('common.close')} className="p-1 text-gray-300 hover:text-white">
        <X size={16} />
      </button>
    </div>
  )
}
