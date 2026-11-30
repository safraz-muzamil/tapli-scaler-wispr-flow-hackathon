import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { IS_PHONE_DEMO } from '@/lib/api'
import { NAV } from './Sidebar'

/** The four things people open all day. Everything else is in the Menu at the top. Every icon has a word under it. */
const BOTTOM = ['/home', '/leads', '/orders', '/call-assistant']
/** Shorter words for the bottom bar so every label stays on one line, even in Hindi and Tamil. */
const SHORT: Record<string, string> = { '/leads': 'nav.bottomLeads', '/call-assistant': 'nav.bottomVoice' }

export function BottomNav() {
  const { t } = useTranslation()
  const item = 'relative flex min-h-[64px] min-w-0 flex-col items-center justify-start gap-1 px-0.5 pb-3 pt-2 text-center text-xs leading-tight transition-colors'
  return (
    <nav aria-label={t('nav.quickLabel')} style={IS_PHONE_DEMO ? { paddingBottom: 22 } : undefined} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(11,27,77,.06)] md:hidden">
      {NAV.filter((i) => BOTTOM.includes(i.to)).map((i) => (
        <NavLink key={i.to} to={i.to} className={({ isActive }) => cn(item, isActive ? 'font-semibold text-blue-700' : 'text-ink-700')}>
          {({ isActive }) => (
            <>
              <i.icon aria-hidden="true" className="h-6 w-6" strokeWidth={isActive ? 2.4 : 1.9} />
              <span className="max-w-full whitespace-nowrap">{t(SHORT[i.to] ?? i.key)}</span>
              <span aria-hidden="true" className={cn('absolute bottom-1 h-1 w-8 rounded-full', isActive ? 'bg-blue-600' : 'bg-transparent')} />
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
