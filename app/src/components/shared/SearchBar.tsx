import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/** Search box. `collapsible` shows a labelled button that opens the box. */
export function SearchBar({ value, onChange, placeholder, collapsible = false, className }: {
  value: string; onChange: (v: string) => void; placeholder?: string; collapsible?: boolean; className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(!collapsible || !!value)
  const ref = useRef<HTMLInputElement>(null)
  const label = placeholder ?? t('common.search')
  useEffect(() => { if (collapsible && open) ref.current?.focus() }, [open, collapsible])

  if (collapsible && !open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="flex h-12 items-center gap-2 rounded-2xl bg-white shadow-sm px-4 text-md font-medium text-navy-800 transition-colors hover:bg-surface-2">
        <Search className="h-5 w-5" aria-hidden="true" /> {t('common.search')}
      </button>
    )
  }
  return (
    <div className={cn('relative w-full max-w-sm animate-in fade-in-0 duration-200', className)}>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-600" />
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { onChange(''); if (collapsible) setOpen(false) } }}
        placeholder={label}
        aria-label={label}
        className="h-12 w-full rounded-sm border border-ink-200 bg-surface pl-10 pr-12 text-md placeholder:text-ink-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
      {(value || collapsible) && (
        <button type="button" aria-label={t('common.clearSearch')}
          onClick={() => { onChange(''); if (collapsible) setOpen(false) }}
          className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xs text-ink-600 hover:text-navy-900">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
