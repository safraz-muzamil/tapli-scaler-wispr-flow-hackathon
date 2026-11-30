import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

export function LoadingSpinner({ className, label }: { className?: string; label?: string }) {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={label ?? t('common.loading')} className={cn('flex items-center justify-center py-12', className)}>
      <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-600" style={{ animationDuration: '700ms' }} />
    </div>
  )
}

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label={t('common.loading')}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-40 animate-pulse rounded-sm border border-ink-200 bg-surface" />
      ))}
    </div>
  )
}
