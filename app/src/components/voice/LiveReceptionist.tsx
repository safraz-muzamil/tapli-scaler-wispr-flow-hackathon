import { useEffect, useId, useRef, useState } from 'react'
import { Headphones, PhoneIncoming, PhoneOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ThinkingDots } from '@/components/shared/ThinkingDots'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { VOICE_ADDRESS, VoiceAgent, type SavedLead, type VoiceErrorKind, type VoiceLine, type VoiceState } from '@/lib/voiceAgent'

/**
 * Simulate a missed call (guest workspace only): the AI receptionist rings the visitor back.
 * With a voice server it is a real conversation. Without one, or if the server cannot be reached,
 * a short sample call plays so the demo never ends on an error.
 * The speech models run on the voice server (voice-server/); this card is the microphone and speaker.
 */
export function LiveReceptionist() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [state, setState] = useState<VoiceState>('idle')
  const [lines, setLines] = useState<VoiceLine[]>([])
  const [error, setError] = useState<VoiceErrorKind | null>(null)
  const [demo, setDemo] = useState(false)
  const agent = useRef<VoiceAgent | null>(null)
  const timers = useRef<number[]>([])
  const saved = useRef(false)
  const logEnd = useRef<HTMLLIElement | null>(null)
  const base = useId()
  const on = state !== 'idle'

  const clearTimers = () => { timers.current.forEach((x) => window.clearTimeout(x)); timers.current = [] }
  useEffect(() => () => { agent.current?.stop(); clearTimers() }, [])
  useEffect(() => { logEnd.current?.scrollIntoView({ block: 'nearest' }) }, [lines])

  const refresh = () => { for (const k of ['leads', 'voice-stats', 'stats', 'tasks']) void qc.invalidateQueries({ queryKey: [k] }) }

  const addCustomer = async (lead: Pick<SavedLead, 'name' | 'phone'> & Partial<SavedLead>) => {
    if (saved.current) return
    saved.current = true
    try {
      await api.post('/voice/simulated', { name: lead.name, phone: lead.phone, service: lead.service ?? null, notes: lead.notes ?? null, seconds: 45 })
      toast.success(t('autovoice.live.added'))
      refresh()
    } catch { /* the call itself worked; the list refreshes next visit */ }
  }

  /** The sample call: the same steps a real call has, played from a short script. */
  const playSample = () => {
    setDemo(true); setError(null); setLines([]); setState('connecting')
    const say = (who: VoiceLine['who'], key: string, at: number, st: VoiceState) => {
      timers.current.push(window.setTimeout(() => {
        setState(st)
        setLines((l) => [...l, { id: l.length + 1, who, text: t(`autovoice.live.script.${key}`) }])
      }, at))
    }
    say('agent', 's1', 1800, 'speaking'); say('user', 's2', 4600, 'hearing'); say('agent', 's3', 6600, 'speaking')
    say('user', 's4', 9200, 'hearing'); say('agent', 's5', 11200, 'speaking')
    timers.current.push(window.setTimeout(() => {
      void addCustomer({ name: t('autovoice.live.script.name'), phone: '9845012345', service: t('autovoice.live.script.service') })
    }, 12400))
    timers.current.push(window.setTimeout(() => setState('idle'), 14000))
  }

  const hangUp = () => { agent.current?.stop(); agent.current = null; clearTimers(); setState('idle') }

  const start = () => {
    saved.current = false
    setLines([]); setError(null); setDemo(false)
    if (!VOICE_ADDRESS) { playSample(); return }
    let heard = false
    agent.current = new VoiceAgent(VOICE_ADDRESS, {
      onState: setState,
      onLines: (l) => { heard = heard || l.length > 0; setLines(l) },
      onLeadSaved: (lead) => { void addCustomer(lead) },
      onError: (kind) => {
        if (!kind) { setError(null); return }
        // no microphone, no permission or a busy server: say so. If the server cannot be reached, play the sample call instead.
        if ((kind === 'connect' || kind === 'server' || kind === 'busy' || kind === 'closed') && !heard) { agent.current = null; playSample(); return }
        setError(kind)
      },
    })
    void agent.current.start()
  }

  const toggle = () => { if (on) hangUp(); else start() }

  return (
    <section className="mb-5 rounded-2xl border border-ink-100 bg-white p-5 shadow-sm sm:mb-8 sm:p-6" aria-labelledby={`${base}-title`}>
      <div className="flex flex-col items-center text-center">
        <h2 id={`${base}-title`} className="font-brand text-xl font-semibold text-navy-900">{t('autovoice.live.title')}</h2>
        <p className="mt-1 text-md text-muted">{t('autovoice.live.sub')}</p>

        {/* the same two rings as the opening screen (blue, then amber): they spread out while the phone rings and while the receptionist speaks */}
        <span aria-hidden="true" className="relative mt-5 flex h-20 w-20 items-center justify-center">
          {(state === 'speaking' || state === 'connecting') && (
            <>
              <span className="phone-anim absolute h-20 w-20 rounded-full bg-blue-600/20" style={{ animation: 'phone-ring 1.4s ease-out 100ms infinite both' }} />
              <span className="phone-anim absolute h-20 w-20 rounded-full bg-amber-400/30" style={{ animation: 'phone-ring 1.4s ease-out 400ms infinite both' }} />
            </>
          )}
          <span
            className={cn(
              'relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-colors duration-200',
              state === 'idle' ? 'border-ink-200 bg-white text-ink-600' : 'border-blue-600 bg-white text-blue-600',
              state === 'hearing' && 'bg-blue-50',
              state === 'speaking' && 'bg-blue-600 text-white',
              (state === 'thinking' || state === 'connecting') && 'motion-safe:animate-pulse',
            )}
          >
            <PhoneIncoming className="h-8 w-8" />
          </span>
        </span>
        <p role="status" className="mt-3 flex min-h-[28px] items-center gap-2 font-brand text-lg font-semibold text-navy-900">
          {state === 'connecting' ? t('autovoice.live.ringing') : t(`autovoice.live.state.${state}`)}
          {(state === 'connecting' || state === 'hearing' || state === 'thinking') && <ThinkingDots />}
        </p>

        <Button size="lg" variant={on ? 'secondary' : 'primary'} className="mt-3 w-full max-w-xs text-lg" onClick={toggle}>
          {on ? <PhoneOff className="h-5 w-5" aria-hidden="true" /> : <PhoneIncoming className="h-5 w-5" aria-hidden="true" />}
          {on ? t('autovoice.live.end') : t('autovoice.live.start')}
        </Button>
        <p className="mt-3 flex items-center gap-1.5 text-base text-muted"><Headphones className="h-4 w-4" aria-hidden="true" /> {t('autovoice.live.tip')}</p>
        <p role="alert" className="mt-2 min-h-[24px] text-md font-medium text-error">{error ? t(`autovoice.live.err.${error === 'server' ? 'connect' : error}`) : ''}</p>
      </div>

      {lines.length > 0 && (
        <ul className="mt-2 flex max-h-80 flex-col gap-2 overflow-y-auto" aria-label={t('autovoice.live.title')}>
          {lines.map((l) => (
            <li key={l.id} className={cn('max-w-[85%] rounded-xl px-3.5 py-2.5 text-md text-navy-900', l.who === 'user' ? 'self-end bg-blue-50' : 'self-start bg-surface-2')}>
              <span className="block text-sm text-muted">{l.who === 'user' ? t('autovoice.live.you') : t('autovoice.live.agent')}</span>
              {l.text}
            </li>
          ))}
          <li ref={logEnd} aria-hidden="true" />
        </ul>
      )}
      {demo && lines.length > 0 && <p className="mt-3 text-center text-base text-muted">{t('autovoice.live.demoNote')}</p>}
    </section>
  )
}
