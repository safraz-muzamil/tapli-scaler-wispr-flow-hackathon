import { useTranslation } from 'react-i18next'
import { useUI } from '@/hooks/useUI'

/** One big floating button with words on it. */
export function FAB({ variant = 'customer' }: { variant?: 'customer' | 'cost' }) {
  const ui = useUI()
  const { t } = useTranslation()
  const label = variant === 'cost' ? t('costs.add') : t('leads.add')
  return (
    <div className="fixed bottom-24 right-4 z-30 md:bottom-8 md:right-8">
      <button
        type="button"
        onClick={() => (variant === 'cost' ? ui.openExpense() : ui.openNewLead())}
        className="flex min-h-[56px] items-center gap-2 rounded-xl bg-blue-600 px-6 font-brand text-md font-semibold text-white shadow-lg transition-all duration-150 ease-tap hover:bg-blue-700 active:scale-95"
      >
        {label}
      </button>
    </div>
  )
}
