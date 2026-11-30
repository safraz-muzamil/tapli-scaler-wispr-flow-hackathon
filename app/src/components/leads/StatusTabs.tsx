import { cn } from '@/lib/utils'

export interface TabDef<K extends string = string> { key: K; label: string; count?: number }

/** Big pill tabs with a count. Words only, no colour-coding to decode. */
export function StatusTabs<K extends string>({ tabs, active, onChange, label }: { tabs: TabDef<K>[]; active: K; onChange: (k: K) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {tabs.map((t) => {
        const isActive = t.key === active
        return (
          <div key={t.key} className="relative shrink-0">
          <button
            aria-pressed={isActive}
            onClick={() => onChange(t.key)}
            className={cn(
              'flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-md font-medium transition-all duration-150 ease-tap sm:gap-2 sm:px-5 sm:text-md',
              isActive ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-navy-800 shadow-sm hover:bg-surface-2',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={cn('min-w-[24px] rounded-xl px-1.5 py-0.5 text-center text-sm font-semibold', isActive ? 'bg-white text-blue-700' : 'bg-white text-navy-800 ring-1 ring-ink-200')}>{t.count}</span>
            )}
          </button>
          </div>
        )
      })}
    </div>
  )
}
