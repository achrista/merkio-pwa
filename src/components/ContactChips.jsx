import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Mail, Phone } from 'lucide-react'
import { findContacts } from '../utils/contacts'

const KINDS = { phone: [Phone, 'todo.call'], email: [Mail, 'todo.email'], link: [ExternalLink, 'todo.open_link'] }

/** Nummern, Adressen und Links aus Name und Notiz als Chips. Ohne Treffer unsichtbar. */
export default function ContactChips({ name, note }) {
  const { t } = useTranslation()
  const contacts = useMemo(() => findContacts(`${name || ''}\n${note || ''}`), [name, note])
  if (!contacts.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {contacts.map(({ type, value, href }) => {
        const [Icon, label] = KINDS[type]
        return (
          <a
            key={href}
            href={href}
            title={value}
            {...(type === 'link' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="inline-flex items-center gap-1.5 max-w-full text-xs px-2.5 py-1 rounded-full bg-blue-50 text-blue-800"
          >
            <Icon size={13} className="shrink-0" aria-hidden />
            <span className="shrink-0 font-medium">{t(label)}</span>
            <span className="truncate opacity-70">{value.replace(/^https?:\/\/(www\.)?/i, '')}</span>
          </a>
        )
      })}
    </div>
  )
}
