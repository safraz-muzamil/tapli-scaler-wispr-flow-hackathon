import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/**
 * An on/off switch. It is a real button with role="switch", so a screen reader says "on" or "off".
 * Give it a label by id. The word On / Off sits beside the track, so the state is never colour alone.
 * The track is small and slim; the button around it is 44px tall so it is easy to tap.
 */
export function Switch({ checked, onChange, labelledBy, describedBy, disabled }: { checked: boolean; onChange: (v: boolean) => void; labelledBy: string; describedBy?: string; disabled?: boolean }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-full pl-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
    >
      <span aria-hidden="true" className={cn('min-w-[2rem] text-right text-base font-semibold', checked ? 'text-blue-700' : 'text-ink-600')}>{checked ? t('common.on') : t('common.off')}</span>
      <span aria-hidden="true" className={cn('relative inline-block h-7 w-12 rounded-full transition-colors duration-200 ease-out', checked ? 'bg-blue-600' : 'bg-ink-500')}>
        <span className={cn('absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(11,27,77,0.35)] transition-transform duration-200 ease-out', checked ? 'translate-x-5' : 'translate-x-0')} />
      </span>
    </button>
  )
}
