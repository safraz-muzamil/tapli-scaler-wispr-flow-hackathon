import { Link, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Sidebar } from './Sidebar'
import { BottomNav } from './BottomNav'
import { MobileMenu } from './MobileMenu'
import { GlobalOverlays } from './GlobalOverlays'
import { LanguageDropdown } from '@/components/shared/LanguageDropdown'
import { AskTapli, ASK_TAPLI_OPEN } from '@/components/ask/AskTapli'
import { Mic } from 'lucide-react'
import { VoiceHighlighter } from '@/components/ask/VoiceHighlighter'
import logo from '@/assets/tapli-F-horizontal.svg'

export function AppLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  return (
    <div className="app-shell min-h-screen bg-surface">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-white focus:px-4 focus:py-3 focus:shadow">{t('nav.skip')}</a>
      <Sidebar />
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-ink-100 bg-white/95 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] backdrop-blur md:hidden">
        <MobileMenu />
        <Link to="/home" aria-label="tapli" className="flex min-h-[44px] items-center"><img src={logo} alt="tapli" className="h-8" /></Link>
        <LanguageDropdown />
      </header>
      <main id="main" className="md:pl-[240px]">
        <div className="mx-auto max-w-[1100px] px-4 pb-28 pt-4 sm:px-6 sm:pt-6 md:pb-12">
          {/* Ask Tapli, always in view just under the header */}
          <div className="mb-4 flex md:justify-end">
            <button type="button" onClick={() => window.dispatchEvent(new Event(ASK_TAPLI_OPEN))} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-blue-200 bg-white px-5 font-brand text-md font-semibold text-blue-700 shadow-sm transition-transform duration-150 active:scale-95 md:w-auto">
              <Mic className="h-5 w-5" aria-hidden="true" /> {t('askTapli.button')}
            </button>
          </div>
          {/* a short fade on every screen change, like moving between screens in an app */}
          <div key={pathname} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none"><Outlet /></div>
        </div>
      </main>
      <BottomNav />
      <GlobalOverlays />
      <VoiceHighlighter />
      <AskTapli />
    </div>
  )
}
