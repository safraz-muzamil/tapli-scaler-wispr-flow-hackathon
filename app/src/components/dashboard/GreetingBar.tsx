import { useTranslation } from 'react-i18next'
import { Avatar } from '@/components/shared/Avatar'
import { currentLocale } from '@/i18n'
import { greeting } from '@/lib/dates'

export function GreetingBar({ businessName, photo }: { businessName?: string; photo?: string | null }) {
  const { t } = useTranslation()
  const today = new Date().toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div className="mb-3 flex items-center justify-between gap-3 sm:mb-6 sm:gap-4">
      <div>
        <h2 className="font-brand text-xl font-semibold leading-tight text-navy-900 sm:text-2xl">{t('home.hello', { greeting: greeting(), name: businessName ?? '…' })}</h2>
        <p className="mt-1 text-md text-muted">{today}</p>
      </div>
      <Avatar name={businessName ?? 'T'} src={photo} size={44} className="rounded-full" />
    </div>
  )
}
