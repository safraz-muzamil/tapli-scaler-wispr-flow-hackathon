import { Bell, CheckCheck, PhoneIncoming } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { WhatsAppIcon } from '@/components/shared/BrandIcons'
import { cn } from '@/lib/utils'
import { SAMPLE_CUSTOMER, SAMPLE_MESSAGES } from './sampleMessages'

/** Example job, drawn in code so it stays crisp and uses the brand tokens. All names and amounts are made up. */
export function PhoneMock({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <figure className={cn('relative mx-auto w-full max-w-[460px]', className)} aria-label={t('landing.phone.label')}>
      <div aria-hidden="true" className="absolute -right-6 top-6 h-56 w-56 rounded-full border-[26px] border-amber-500/90 sm:-right-10 sm:h-72 sm:w-72 sm:border-[32px]" />
      <div aria-hidden="true" className="absolute -left-10 bottom-10 h-48 w-48 rounded-full border-[18px] border-blue-100" />

      <div aria-hidden="true" className="relative mx-auto h-[640px] w-[270px] rounded-[40px] border-[9px] border-navy-900 bg-white shadow-lg sm:h-[690px] sm:w-[290px]">
        <div className="absolute left-1/2 top-0 z-10 h-5 w-24 -translate-x-1/2 rounded-b-2xl bg-navy-900" />
        <div className="flex h-full flex-col overflow-hidden rounded-[30px] bg-surface">
          <div className="flex items-center gap-3 bg-navy-900 px-4 pb-3 pt-8 text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold">{SAMPLE_CUSTOMER.initial}</span>
            <div className="min-w-0 leading-tight"><p className="text-sm font-medium">{SAMPLE_CUSTOMER.name}</p><p className="text-xs text-blue-100">{t('landing.phone.customer')}</p></div>
            <WhatsAppIcon className="ml-auto h-4 w-4 text-wa" />
          </div>
          <div className="flex flex-1 flex-col justify-end gap-2.5 px-3 pb-4 pt-3 text-[13px] leading-snug">
            <p className="mx-auto rounded-full bg-white px-3 py-1 text-[11px] text-muted shadow-sm">{t('landing.phone.today')}</p>
            <div className="max-w-[82%] self-start rounded-2xl rounded-tl-md bg-white px-3 py-2 text-navy-900 shadow-sm">{t('landing.phone.msg1')}</div>
            <div className="max-w-[90%] self-end rounded-2xl rounded-tr-md bg-blue-100 px-3 py-2 text-navy-900">
              {SAMPLE_MESSAGES.price}
              <span className="mt-2 flex h-9 items-center justify-center rounded-lg bg-blue-600 text-xs font-medium text-white">{t('landing.phone.view')}</span>
              <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-muted">10:42 <CheckCheck className="h-3.5 w-3.5 text-blue-600" /></span>
            </div>
            <div className="max-w-[62%] self-start rounded-2xl rounded-tl-md bg-white px-3 py-2 text-navy-900 shadow-sm">{t('landing.phone.reply')}</div>
            <p className="mx-auto rounded-full bg-white px-3 py-1 text-[11px] text-muted shadow-sm">{t('landing.phone.later')}</p>
            <div className="max-w-[90%] self-end rounded-2xl rounded-tr-md bg-blue-100 px-3 py-2 text-navy-900">{t('landing.phone.repeatMsg')}</div>
            <div className="max-w-[62%] self-start rounded-2xl rounded-tl-md bg-white px-3 py-2 text-navy-900 shadow-sm">{t('landing.phone.repeatReply')}</div>
          </div>
        </div>
      </div>

      <FloatCard className="-left-3 top-10 sm:-left-8 xl:-left-24" delay="0s" icon={<PhoneIncoming className="h-5 w-5 text-navy-900" aria-hidden="true" />} tone="bg-amber-500">
        <p className="text-base font-semibold text-navy-900">{t('landing.phone.missedTitle')}</p>
        <p className="text-sm text-muted">{t('landing.phone.missedText')}</p>
      </FloatCard>
      <FloatCard className="-right-3 bottom-24 sm:bottom-auto sm:top-[47%] sm:-right-8 xl:-right-20" delay="1.2s" icon={<CheckCheck className="h-5 w-5 text-white" aria-hidden="true" />} tone="bg-success">
        <p className="text-base font-semibold text-navy-900">{t('landing.phone.advTitle')}</p>
        <p className="text-sm text-muted tabular-nums">{t('landing.phone.advText')}</p>
      </FloatCard>
      <FloatCard className="hidden sm:flex sm:-left-8 xl:-left-20 bottom-14" delay="2.4s" icon={<Bell className="h-5 w-5 text-white" aria-hidden="true" />} tone="bg-blue-600">
        <p className="text-base font-semibold text-navy-900">{t('landing.phone.dueTitle')}</p>
        <p className="text-sm text-muted">{t('landing.phone.dueText')}</p>
      </FloatCard>

      <figcaption className="mt-7 text-center text-sm text-muted">{t('landing.phone.caption')}</figcaption>
    </figure>
  )
}

function FloatCard({ className, icon, tone, delay, children }: { className?: string; icon: React.ReactNode; tone: string; delay: string; children: React.ReactNode }) {
  return (
    <div style={{ animationDelay: delay }} className={cn('landing-float absolute z-20 flex items-center gap-3 rounded-xl bg-white py-2.5 pl-2.5 pr-4 shadow', className)}>
      <span aria-hidden="true" className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', tone)}>{icon}</span>
      <div className="leading-tight">{children}</div>
    </div>
  )
}

/** On a phone the drawn handset would be too tall, so the same story is shown as a short column: call saved, price sent, money in. */
export function MobileStory({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <figure className={cn('rounded-lg border border-ink-200 bg-surface p-3', className)} aria-label={t('landing.phone.label')}>
      <ol className="space-y-2.5">
        <li className="flex items-center gap-3 rounded-2xl bg-white py-2 pl-2 pr-3 shadow-sm">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500"><PhoneIncoming className="h-5 w-5 text-navy-900" /></span>
          <div className="min-w-0 leading-tight"><p className="text-md font-semibold text-navy-900">{t('landing.phone.missedTitle')}</p><p className="text-base text-muted">{t('landing.phone.missedText')}</p></div>
        </li>
        <li className="max-w-[88%] rounded-2xl rounded-tl-md bg-white px-3 py-2 text-base text-navy-900 shadow-sm">{t('landing.phone.msg1')}</li>
        <li className="ml-auto max-w-[94%] rounded-2xl rounded-tr-md bg-blue-100 px-3 py-2 text-base text-navy-900">
          {SAMPLE_MESSAGES.price}
          <span className="mt-2 flex h-10 items-center justify-center rounded-lg bg-blue-600 text-base font-medium text-white">{t('landing.phone.view')}</span>
          <span className="mt-1 flex items-center justify-end gap-1 text-xs text-muted">10:42 <CheckCheck className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" /></span>
        </li>
        <li className="ml-auto max-w-[94%] rounded-2xl rounded-tr-md bg-blue-100 px-3 py-2 text-base text-navy-900"><span className="block text-xs text-muted">{t('landing.phone.later')}</span>{t('landing.phone.repeatMsg')}</li>
        <li className="max-w-[62%] rounded-2xl rounded-tl-md bg-white px-3 py-2 text-base text-navy-900 shadow-sm">{t('landing.phone.repeatReply')}</li>
        <li className="flex items-center gap-3 rounded-2xl bg-white py-2 pl-2 pr-3 shadow-sm">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success"><CheckCheck className="h-5 w-5 text-white" /></span>
          <div className="min-w-0 leading-tight"><p className="text-md font-semibold text-navy-900">{t('landing.phone.advTitle')}</p><p className="text-base text-muted tabular-nums">{t('landing.phone.advText')}</p></div>
        </li>
      </ol>
      <figcaption className="mt-2 text-center text-sm text-muted">{t('landing.phone.caption')}</figcaption>
    </figure>
  )
}
