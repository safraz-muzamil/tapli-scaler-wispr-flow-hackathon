import { CalendarCheck2, ChevronRight, IndianRupee, Inbox, PhoneCall, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useUI } from '@/hooks/useUI'
import { ListenButton } from '@/components/ui/voice'
import { formatTime } from '@/lib/dates'
import type { Task } from '@/types'

const META: Record<Task['type'], { icon: LucideIcon; bg: string; verb: string; text: string }> = {
  followup: { icon: PhoneCall, bg: 'bg-amber-100 text-amber-800', verb: 'common.call', text: 'home.taskCall' },
  payment_due: { icon: IndianRupee, bg: 'bg-[#D1FAE5] text-[#065F46]', verb: 'home.doCollect', text: 'home.taskCollect' },
  call_again: { icon: PhoneCall, bg: 'bg-amber-100 text-amber-800', verb: 'common.call', text: 'home.taskRepeat' },
  new_lead: { icon: Inbox, bg: 'bg-blue-100 text-blue-700', verb: 'home.doReply', text: 'home.taskNew' },
}

export function TodaySchedule({ tasks }: { tasks?: Task[] }) {
  const { t } = useTranslation()
  const ui = useUI()
  const open = (x: Task) => (x.entity_type === 'lead' ? ui.openLead(x.entity_id) : x.entity_type === 'client' ? ui.openClient(x.entity_id) : ui.openOrder(x.entity_id))
  return (
    <section className="rounded-2xl border border-ink-100 bg-white shadow-sm" aria-labelledby="today-h">
      <header className="flex items-center gap-2.5 border-b border-ink-200 px-5 py-4">
        <h2 id="today-h" className="font-brand text-xl font-semibold text-navy-900">{t('home.tasksTitle')}</h2>
        {tasks && <span className="rounded-xl bg-blue-600 px-2.5 py-0.5 text-base font-semibold text-white">{tasks.length}</span>}
        {tasks && tasks.length > 0 && <ListenButton className="ml-auto" text={[t('speak.tasks', { count: tasks.length }), ...tasks.map((x) => (x.name ? t(META[x.type].text, { name: x.name }) : x.title))].join('. ')} />}
      </header>
      {!tasks ? (
        <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-sm bg-surface" />)}</div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-lg bg-primary-soft text-blue-600"><CalendarCheck2 className="h-7 w-7" /></span>
          <p className="font-brand text-lg font-semibold text-navy-900">{t('home.tasksDone')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-ink-100">
          {tasks.map((x) => {
            const m = META[x.type]
            return (
              <li key={`${x.type}-${x.entity_id}`}>
                <button type="button" onClick={() => open(x)} className="group flex min-h-[72px] w-full items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-blue-50/50">
                  <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${m.bg}`}><m.icon className="h-6 w-6" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-md font-medium text-navy-900">{x.name ? t(m.text, { name: x.name }) : x.title}</span>
                    <span className="block break-words text-base text-muted">{x.service ?? x.subtitle}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-medium text-blue-700">{t(m.verb)}</span>
                    <span className="block text-sm text-muted">{x.time ? formatTime(x.time) : t('common.today')}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-600" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
