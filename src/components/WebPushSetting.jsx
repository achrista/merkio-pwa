import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pushSupported, needsHomeScreen, currentSubscription, enablePush, disablePush } from '../utils/webPush'

const BLUE = '#0050AA'

/** Einstellungen: Benachrichtigungen in diesem Browser (Web-Push). */
export default function WebPushSetting() {
  const { t } = useTranslation()
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const supported = pushSupported()
  const homeScreen = needsHomeScreen()

  useEffect(() => {
    let alive = true
    currentSubscription().then((s) => { if (alive) setOn(!!s && Notification.permission === 'granted') }).catch(() => {})
    return () => { alive = false }
  }, [])

  async function toggle() {
    setBusy(true)
    setMsg('')
    try {
      if (on) {
        await disablePush()
        setOn(false)
      } else {
        const result = await enablePush()
        if (result === 'on') setOn(true)
        else setMsg(t(`push.${result}`))
      }
    } catch {
      setMsg(t('push.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <div className="text-sm text-gray-800">{t('push.title')}</div>
          <div className="text-xs text-gray-400">{t('push.hint')}</div>
        </div>
        {supported && !homeScreen && (
          <button
            onClick={toggle}
            disabled={busy}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border disabled:opacity-50 ${on ? 'text-gray-600 border-gray-300' : 'text-white'}`}
            style={on ? undefined : { backgroundColor: BLUE, borderColor: BLUE }}
          >
            {on ? t('push.disable') : t('push.enable')}
          </button>
        )}
      </div>
      {on && <div className="text-xs text-green-600 mt-1">✓ {t('push.on')}</div>}
      {!supported && !homeScreen && <div className="text-xs text-gray-500 mt-1">{t('push.unsupported')}</div>}
      {homeScreen && <div className="text-xs text-gray-500 mt-1">{t('push.ios_hint')}</div>}
      {msg && <div className="text-xs text-red-500 mt-1">{msg}</div>}
    </div>
  )
}
