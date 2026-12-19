import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import api from '../api/client'

// Foto an einem Einkaufsartikel (v1.0.22). Wie beim Rezeptfoto über axios geladen, damit
// das Token nicht in der Adresse steht und ein abgelaufenes erneuert wird. Ein neues Foto
// hat immer eine neue photoId – sie ist zugleich die Version für den Zwischenspeicher.
const cache = new Map() // "itemId:photoId:size" -> Promise<objectUrl>

function loadPhoto(itemId, photoId, thumb) {
  const key = `${itemId}:${photoId}:${thumb ? 't' : 'f'}`
  if (!cache.has(key)) {
    const request = api
      .get(`/items/${itemId}/photo`, { params: { ...(thumb ? { size: 'thumb' } : {}), v: photoId }, responseType: 'blob' })
      .then((res) => URL.createObjectURL(res.data))
    request.catch(() => cache.delete(key))
    cache.set(key, request)
  }
  return cache.get(key)
}

export function useItemPhotoUrl(item, thumb = false) {
  const photoId = item?.photoId ?? null
  const key = photoId ? `${item.id}:${photoId}:${thumb}` : null
  const [loaded, setLoaded] = useState(null)
  useEffect(() => {
    if (!key) return
    let active = true
    loadPhoto(item.id, photoId, thumb).then((url) => { if (active) setLoaded({ key, url }) }).catch(() => {})
    return () => { active = false }
  }, [key, item?.id, photoId, thumb])
  return loaded && loaded.key === key ? loaded.url : null
}

/** Foto groß über allem; Tippen oder ✕ schließt. */
export function PhotoViewer({ item, onClose }) {
  const { t } = useTranslation()
  const url = useItemPhotoUrl(item, false)
  return (
    <div className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4" onClick={onClose} role="dialog" aria-label={t('item.photo')}>
      <button onClick={onClose} className="absolute top-4 right-4 text-white" aria-label={t('common.close', 'Schließen')}><X size={26} /></button>
      {url
        ? <img src={url} alt={item.name} className="max-w-full max-h-full rounded-lg object-contain" />
        : <span className="text-white text-sm">{t('common.loading')}</span>}
    </div>
  )
}
