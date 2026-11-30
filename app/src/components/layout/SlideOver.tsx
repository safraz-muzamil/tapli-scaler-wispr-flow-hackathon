import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { ArrowLeft, ChevronLeft, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/** Right-hand panel (side panel on desktop, full screen on phones). */
export function SlideOver({ open, onClose, onBack, title, description, children, wide }: {
  open: boolean; onClose: () => void; onBack?: () => void; title: string; description?: string; children: ReactNode; wide?: boolean
}) {
  const { t } = useTranslation()
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-navy-900/30 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed inset-y-0 right-0 z-40 flex w-full flex-col bg-white shadow-lg outline-none data-[state=open]:animate-slide-in-right data-[state=closed]:animate-slide-out-right',
            wide ? 'sm:max-w-[680px]' : 'sm:max-w-[600px]',
          )}
        >
          <header className="flex shrink-0 items-center gap-2 border-b border-ink-200 px-3 py-2 sm:px-5">
            {onBack && (
              <button type="button" onClick={onBack} className="flex min-h-[48px] items-center gap-1.5 rounded-xs px-2 text-md font-medium text-ink-700 hover:bg-surface-2">
                <ArrowLeft className="h-5 w-5" aria-hidden="true" /> {t('common.back')}
              </button>
            )}
            {/* on a phone a screen like this closes with a Back arrow on the left, the way apps do */}
            {!onBack && (
              <DialogPrimitive.Close className="flex min-h-[48px] items-center gap-0.5 rounded-xs pl-1 pr-3 text-md font-medium text-blue-700 sm:hidden">
                <ChevronLeft className="h-6 w-6" aria-hidden="true" /> {t('common.back')}
              </DialogPrimitive.Close>
            )}
            <div className="min-w-0 flex-1 px-1 max-sm:text-center">
              <DialogPrimitive.Title className="truncate font-brand text-lg font-semibold text-navy-900">{title}</DialogPrimitive.Title>
              {description && <p className="truncate text-sm text-muted">{description}</p>}
            </div>
            <DialogPrimitive.Close className="hidden min-h-[48px] items-center gap-1.5 rounded-xs px-3 text-md font-medium text-ink-700 hover:bg-surface-2 sm:flex">
              <X className="h-5 w-5" aria-hidden="true" /> {t('common.close')}
            </DialogPrimitive.Close>
          </header>
          <div className="flex-1 overflow-y-auto">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export function PanelSection({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('border-b border-ink-200 px-4 py-5 last:border-b-0 sm:px-5', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h3 className="font-brand text-lg font-semibold text-navy-900">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
