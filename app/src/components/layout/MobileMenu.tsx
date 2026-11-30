import { useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Menu, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { SideMenu } from './Sidebar'
import logo from '@/assets/tapli-F-horizontal.svg'

/** Phone: the same left menu as the computer, slid in from the left. */
export function MobileMenu() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <button type="button" className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-ink-100 bg-white shadow-sm px-3 text-base font-semibold text-navy-800 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
          <Menu className="h-5 w-5" aria-hidden="true" /> {t('nav.menu')}
        </button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-navy-900/50 backdrop-blur-sm" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[290px] max-w-[85vw] flex-col bg-white shadow-xl focus:outline-none">
          <DialogPrimitive.Title className="sr-only">{t('nav.menuLabel')}</DialogPrimitive.Title>
          <div className="flex h-16 shrink-0 items-center justify-between px-5">
            <Link to="/home" onClick={() => setOpen(false)} className="flex min-h-[44px] items-center"><img src={logo} alt="tapli" className="h-8" /></Link>
            <DialogPrimitive.Close className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-3 text-base font-semibold text-navy-800 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
              <X className="h-5 w-5" aria-hidden="true" /> {t('common.close')}
            </DialogPrimitive.Close>
          </div>
          <SideMenu onNavigate={() => setOpen(false)} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
