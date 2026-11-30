import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { initials } from '@/lib/utils'
import { readableOn } from '@/lib/color'
import { LanguageDropdown } from './LanguageDropdown'
import logo from '@/assets/tapli-F-horizontal.svg'

export function PublicHeader({ name, color, logoUrl, subtitle, phone, showLanguage }: { name: string; color: string; logoUrl?: string | null; subtitle?: string; phone?: string; showLanguage?: boolean }) {
  const fg = readableOn(color)
  return (
    <header style={{ background: color, color: fg }} className="print:bg-white print:text-navy-900">
      {showLanguage && <div className="mx-auto flex max-w-3xl justify-end px-6 pt-4 print:hidden"><LanguageDropdown className="border-transparent bg-white shadow-sm" /></div>}
      <div className={`mx-auto flex max-w-3xl items-center gap-4 px-6 ${showLanguage ? 'pb-7 pt-3' : 'py-7'}`}>
        {logoUrl ? <img src={logoUrl} alt="" className="h-14 w-14 rounded-lg object-cover" /> : (
          <div aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-lg font-brand text-xl font-semibold" style={{ background: fg === '#FFFFFF' ? 'rgba(255,255,255,.18)' : 'rgba(11,27,77,.12)' }}>{initials(name)}</div>
        )}
        <div className="min-w-0">
          <p role="heading" aria-level={1} className="truncate font-brand text-2xl font-semibold">{name}</p>
          {(subtitle || phone) && <p className="text-md opacity-90">{subtitle}{subtitle && phone ? ' · ' : ''}{phone}</p>}
        </div>
      </div>
    </header>
  )
}

export function PublicFooter() {
  const { t } = useTranslation()
  return (
    <footer className="mx-auto flex max-w-3xl flex-col items-center gap-3 px-6 py-8 text-base text-muted print:hidden">
      <p className="flex items-center gap-2">{t('public.poweredBy')} <a href="/" aria-label="tapli"><img src={logo} alt="tapli" className="h-6" /></a></p>
    </footer>
  )
}

export function PublicPage({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-surface print:bg-white">{children}</div>
}

export function PublicCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-3xl px-6 ${className}`}>{children}</div>
}
