import { MoneyDisplay } from '@/components/shared/MoneyDisplay'
import { cn } from '@/lib/utils'

/** One number. On a phone it is a slim row (name on the left, number on the right) so five of them do not push today's list off the screen. */
export function StatCard({ label, value, money, tone, hint, className }: {
  label: string; value?: number; money?: boolean; tone: string; hint?: string; className?: string
}) {
  return (
    <div className={cn('flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-sm sm:block sm:p-4', className)}>
      <div className="min-w-0">
        <p className="text-sm text-muted">{label}</p>
        {hint && <p className="text-sm text-muted sm:mt-0.5">{hint}</p>}
      </div>
      <p className={cn('shrink-0 font-brand text-xl font-semibold tabular-nums sm:mt-1', tone)}>
        {value === undefined ? <span className="inline-block h-7 w-20 animate-pulse rounded-xs bg-surface-2 align-middle" /> : money ? <MoneyDisplay paise={value} tone="default" className={cn('!text-xl', tone)} emptyDash={false} /> : value}
      </p>
    </div>
  )
}
