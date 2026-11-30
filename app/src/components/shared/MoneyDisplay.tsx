import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/formatMoney'

const TONES = {
  default: 'text-navy-800', success: 'text-success', amber: 'text-amber-800', warning: 'text-warning', error: 'text-error', muted: 'text-ink-600', navy: 'text-navy-900',
}

export function MoneyDisplay({ paise, tone = 'default', className, emptyDash = true }: {
  paise: number | null | undefined; tone?: keyof typeof TONES; className?: string; emptyDash?: boolean
}) {
  return <span className={cn('font-brand font-semibold tabular-nums', TONES[tone], className)}>{formatMoney(paise, { dash: emptyDash })}</span>
}
