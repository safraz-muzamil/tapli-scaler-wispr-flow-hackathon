import { NavLink, Link } from 'react-router-dom'
import { ClipboardList, Home, IndianRupee, LogOut, PhoneCall, Settings, Share2, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'
import { Avatar } from '@/components/shared/Avatar'
import { LanguageDropdown } from '@/components/shared/LanguageDropdown'
import { PhoneViewButton } from '@/components/shared/PhoneView'
import logo from '@/assets/tapli-F-horizontal.svg'

/** Everything lives in one list, on the left, on a computer and on a phone. No "More" menu. */
export const NAV: { to: string; key: string; icon: LucideIcon }[] = [
  { to: '/home', key: 'nav.home', icon: Home },
  { to: '/call-assistant', key: 'nav.voice', icon: PhoneCall }, // the AI Receptionist (the old address keeps working)
  { to: '/leads', key: 'nav.newCustomers', icon: UserPlus },
  { to: '/orders', key: 'nav.orders', icon: ClipboardList },
  { to: '/profits', key: 'nav.profits', icon: IndianRupee },
  { to: '/clients', key: 'nav.customers', icon: Users },
  { to: '/share', key: 'nav.share', icon: Share2 },
  { to: '/settings', key: 'nav.settings', icon: Settings },
]

const row = 'group relative flex min-h-[48px] w-full items-center gap-3 rounded-sm px-4 text-md transition-colors duration-150 ease-tap'

/** The menu itself: the side bar on a computer, the left drawer on a phone. */
export function SideMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation()
  const { vendor, logout } = useAuth()
  return (
    <>
      <nav className="flex-1 space-y-1 overflow-y-auto px-4 pb-4 pt-2" aria-label={t('nav.menuLabel')}>
        {NAV.map((i) => (
          <NavLink key={i.to} to={i.to} onClick={onNavigate} className={({ isActive }) => cn(row, isActive ? 'bg-blue-50 font-semibold text-blue-700' : 'text-navy-800 hover:bg-surface')}>
            {({ isActive }) => (
              <>
                {isActive && <span aria-hidden="true" className="absolute -left-4 bottom-2 top-2 w-1 rounded-r-full bg-blue-600" />}
                <i.icon aria-hidden="true" className="h-6 w-6 shrink-0" strokeWidth={isActive ? 2.2 : 1.9} />
                {t(i.key)}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-3 border-t border-ink-200 p-4">
        <LanguageDropdown className="w-full" />
        {vendor?.is_guest && <PhoneViewButton className="flex w-full" />}
        <div className="flex items-center gap-3">
          <Avatar name={vendor?.business_name ?? 'tapli'} src={vendor?.logo_url} size={40} />
          <p className="min-w-0 flex-1 truncate text-md font-medium text-navy-900">{vendor?.business_name}</p>
          <button
            type="button"
            aria-label={t('nav.signOut')}
            title={t('nav.signOut')}
            onClick={() => { onNavigate?.(); logout() }}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-navy-700 transition-colors hover:bg-surface hover:text-navy-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <LogOut aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </div>
    </>
  )
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[240px] flex-col border-r border-ink-200 bg-white md:flex">
      <div className="flex h-20 shrink-0 items-center px-6">
        <Link to="/home" className="flex min-h-[44px] items-center"><img src={logo} alt="tapli" className="h-9" /></Link>
      </div>
      <SideMenu />
    </aside>
  )
}
