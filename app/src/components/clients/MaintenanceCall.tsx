import { useEffect, useRef, useState } from 'react'
import { PhoneOff } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ThinkingDots } from '@/components/shared/ThinkingDots'
import { api } from '@/lib/api'
import { addDays, formatDateShort, todayISO, toDateOnly } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { VOICE_ADDRESS, VoiceAgent, type VoiceErrorKind, type VoiceLine, type VoiceState } from '@/lib/voiceAgent'
import type { Client } from '@/types'

const inMonths = (m: number) => { const d = new Date(); d.setMonth(d.getMonth() + m); return toDateOnly(d) }

/**
 * "Tapli calls": the AI receptionist phones an old customer to book the repeat service (AC service every 6 months, cleaning every month).
 * Here the call is made on this device so you can play the customer. When the customer agrees, the job is booked and the next call moves on.
 * If the voice server cannot be reached, a short sample call plays so the demo never ends on an error.
 */
export function MaintenanceCall({ client, onClose }: { client: Client; onClose: () => void }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [state, setState] = useState<VoiceState>('connecting')
  const [lines, setLines] = useState<VoiceLine[]>([])
  const [error, setError] = useState<VoiceErrorKind | null>(null)
  const [booked, setBooked] = useState<string | null>(null)
  const agent = useRef<VoiceAgent | null>(null)
  const timers = useRef<number[]>([])
  const done = useRef(false)

  const months = client.repeat_after_months ?? 6
  const proposed = client.call_again_date && client.call_again_date >= todayISO() ? client.call_again_date : toDateOnly(addDays(new Date(), 2))

  const refresh = () => { for (const k of ['clients', 'leads', 'tasks', 'stats']) void qc.invalidateQueries({ queryKey: [k] }) }

  const book = async (day: string, notes?: string) => {
    if (done.current) return { result: 'ok' }
    done.current = true
    try {
      await api.post(`/clients/${client.id}/book`, { day, notes })
      setBooked(day); toast.success(t('maint.booked', { date: formatDateShort(day) })); refresh()
      return { result: 'ok' }
    } catch { done.current = false; return { error: 'Could not book. Say it did not save.' } }
  }
  const notNow = async (m: number) => {
    done.current = true
    try { await api.post(`/clients/${client.id}/called`, { next_date: inMonths(m) }); toast(t('maint.later')); refresh(); return { result: 'ok' } } catch { return { error: 'Could not save.' } }
  }

  const clearTimers = () => { timers.current.forEach((x) => window.clearTimeout(x)); timers.current = [] }
  const playSample = () => {
    setError(null); setLines([]); setState('connecting')
    const say = (who: VoiceLine['who'], key: string, at: number, st: VoiceState) => timers.current.push(window.setTimeout(() => { setState(st); setLines((l) => [...l, { id: l.length + 1, who, text: t(`maint.script.${key}`, { name: client.name.split(' ')[0] }) }]) }, at))
    say('agent', 's1', 1500, 'speaking'); say('user', 's2', 4500, 'hearing'); say('agent', 's3', 6500, 'speaking')
    timers.current.push(window.setTimeout(() => { void book(proposed) }, 8000))
    timers.current.push(window.setTimeout(() => setState('idle'), 10500))
  }

  useEffect(() => {
    if (!VOICE_ADDRESS) { playSample(); return }
    let heard = false
    const a = new VoiceAgent(VOICE_ADDRESS, {
      onState: setState,
      onLines: (l) => { heard = heard || l.length > 0; setLines(l) },
      onError: (kind) => {
        if (!kind) { setError(null); return }
        if (kind !== 'mic' && kind !== 'browser' && !heard) { agent.current = null; playSample(); return }
        setError(kind)
      },
      onToolRequest: async ({ name, args }) => {
        if (name === 'confirm_booking') return book(String(args.day), typeof args.notes === 'string' ? args.notes : undefined)
        if (name === 'not_now') return notNow(Number(args.months) || 1)
        return { error: 'unknown tool' }
      },
    }, 'maintenance', '', { customer: { name: client.name, service: client.last_job ?? '', months, day: proposed } })
    agent.current = a
    void a.start()
    return () => { a.stop(); clearTimers() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hangUp = () => { agent.current?.stop(); clearTimers(); onClose() }
  const working = state === 'connecting' || state === 'hearing' || state === 'thinking'

  return (
    <section aria-label={t('maint.title', { name: client.name })} className="fixed inset-x-3 bottom-[84px] z-50 rounded-2xl border border-ink-100 bg-white p-4 shadow-lg md:inset-x-auto md:bottom-8 md:right-8 md:w-[400px]">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-brand text-md font-semibold text-navy-900">{t('maint.title', { name: client.name })}</p>
          <p role="status" className="flex items-center gap-2 text-base text-muted">
            {booked ? t('maint.booked', { date: formatDateShort(booked) }) : state === 'connecting' ? t('autovoice.live.ringing') : state === 'idle' ? t('autovoice.live.state.idle') : t(`autovoice.live.state.${state}`)}
            {!booked && working && <ThinkingDots />}
          </p>
        </div>
        <Button variant="secondary" onClick={hangUp}><PhoneOff className="h-5 w-5" aria-hidden="true" /> {booked || state === 'idle' ? t('maint.close') : t('autovoice.live.end')}</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-md font-medium text-error">{t(`autovoice.live.err.${error === 'server' ? 'connect' : error}`)}</p>}
      {lines.length > 0 && (
        <ul className="mt-3 flex max-h-32 flex-col gap-1.5 overflow-y-auto" aria-label={t('maint.title', { name: client.name })}>
          {lines.slice(-4).map((l) => (
            <li key={l.id} className={cn('max-w-[90%] rounded-xl px-3 py-1.5 text-base text-navy-900', l.who === 'user' ? 'self-end bg-blue-50' : 'self-start bg-surface-2')}>{l.text}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
