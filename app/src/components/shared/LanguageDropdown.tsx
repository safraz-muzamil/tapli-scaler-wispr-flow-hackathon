import { ChevronDown, Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { LANGUAGES, setLanguage, type LangCode } from '@/i18n'
import { cn } from '@/lib/utils'

/**
 * Language drop-down, always in reach. Picking a language redraws the whole screen straight away, no reload.
 * Tamil, Telugu and Malayalam are listed but switched off ("Coming soon") until a native speaker has checked the words.
 */
export function LanguageDropdown({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'on-dark' }) {
  const { t, i18n } = useTranslation()
  const current = LANGUAGES.find((l) => l.code === i18n.language) ?? LANGUAGES[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          lang={current.code}
          aria-label={`${t('nav.language')}: ${current.native}`}
          className={cn(
            'inline-flex min-h-[44px] items-center gap-2 rounded-sm border px-3 text-md font-medium transition-colors',
            tone === 'on-dark' ? 'border-white/40 bg-transparent text-white hover:bg-white/10' : 'border-ink-300 bg-white text-navy-900 hover:bg-surface-2',
            className,
          )}
        >
          <Languages className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-left">{current.native}</span>
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[240px]">
        <DropdownMenuLabel>{t('nav.language')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current.code} onValueChange={(v) => setLanguage(v as LangCode)}>
          {LANGUAGES.map((l) => (
            <DropdownMenuRadioItem key={l.code} value={l.code} disabled={!l.ready} lang={l.code}>
              <span className="flex-1">{l.native}</span>
              {!l.ready && <span lang={i18n.language} className="text-base font-normal text-ink-700">{t('picker.comingSoon')}</span>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
