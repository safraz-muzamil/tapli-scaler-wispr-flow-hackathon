import { useSpeech } from '@/components/ui/voice'
import { speak } from '@/lib/speak'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, Square } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ThinkingDots } from '@/components/shared/ThinkingDots'
import { useAuth } from '@/hooks/useAuth'
import { api } from '@/lib/api'
import { formatMoney } from '@/lib/formatMoney'
import { matchItems, resolveScreen, type Candidate } from '@/lib/voiceSearch'
import { voiceFocus } from '@/lib/voiceFocus'
import { cn } from '@/lib/utils'
import { VOICE_ADDRESS, VoiceAgent, type VoiceErrorKind, type VoiceLine, type VoiceState } from '@/lib/voiceAgent'
import type { Client, Lead, Order } from '@/types'

export const ASK_TAPLI_OPEN = 'tapli:ask-open'

type Status = 'connecting' | 'listening' | 'thinking' | 'finding' | 'saving' | 'speaking' | 'done'

const ROUTE_OF = { order: '/orders', new_customer: '/leads', old_customer: '/clients' } as const
type Kind = keyof typeof ROUTE_OF

/**
 * Ask Tapli: one floating voice helper on every signed-in screen.
 * The owner says what to open ("Anita's order") or a walk-in to add. The voice server understands it and asks this
 * component to run the search (the data is behind the login), then this opens the page and highlights the row.
 * Adding a walk-in is the only thing it can change.
 */
export function AskTapli() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { vendor } = useAuth()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<VoiceState>('idle')
  const [busy, setBusy] = useState<'finding' | 'saving' | 'done' | null>(null)
  const [lines, setLines] = useState<VoiceLine[]>([])
  const [error, setError] = useState<VoiceErrorKind | null>(null)
  const [transcript, setTranscript] = useState('')
  const [draft, setDraft] = useState({ name: '', phone: '', service: '' })
  const [saveError, setSaveError] = useState('')
  const [keyless, setKeyless] = useState(!VOICE_ADDRESS)
  const savingLead = useRef(false)
  const parseTranscript = (text: string) => {
    setTranscript(text)
    const digitWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
    const normalized = text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine)\b/gi,
      (word) => String(digitWords.indexOf(word.toLowerCase())))
    const name = text.match(/(?:name|नाम|பெயர்)\s*[:：]?\s+(.+?)(?=\s*[,;.]|\s+(?:phone|mobile|service|needs|फ़ोन|सेवा|தொலைபேசி|சேவை)\b|$)/iu)?.[1]
    const phone = normalized.match(/(?:\+91[ -]?)?(?:[0-9][ -]?){10}/)?.[0]
    const service = text.match(/(?:service|needs|सेवा|சேவை)\s*[:：]?\s+([^,;.]+)/iu)?.[1]
      ?? vendor?.services?.find((item) => text.toLowerCase().includes(item.name.toLowerCase()))?.name
    setDraft({ name: name?.trim() ?? '', phone: phone?.replace(/\D/g, '') ?? '', service: service?.trim() ?? '' })
  }
  const speech = useSpeech(parseTranscript)
  const agent = useRef<VoiceAgent | null>(null)
  const doneTimer = useRef(0)
  const linesRef = useRef<VoiceLine[]>([])
  const services = useRef(vendor?.services ?? [])
  services.current = vendor?.services ?? []

  const stop = () => { agent.current?.stop(); agent.current = null; setBusy(null) }
  useEffect(() => () => { agent.current?.stop(); window.clearTimeout(doneTimer.current) }, [])

  // the agent's own words go on the glass card
  useEffect(() => {
    linesRef.current = lines
    const last = lines[lines.length - 1]
    if (last?.who === 'agent') voiceFocus.patch({ answer: last.text })
    const lastUser = [...lines].reverse().find((l) => l.who === 'user')
    if (lastUser) voiceFocus.patch({ asked: lastUser.text })
  }, [lines])

  const flashDone = () => { setBusy('done'); window.clearTimeout(doneTimer.current); doneTimer.current = window.setTimeout(() => setBusy(null), 2500) }

  const lookup = async (kind: Kind): Promise<Candidate[]> => {
    if (kind === 'order') {
      const r = await api.get<{ orders: Order[] }>('/orders?limit=200')
      return r.orders.map((o) => ({ id: o.id, name: o.client_name, service: o.service, phone: o.client_phone, extra: `#${o.order_number}` }))
    }
    if (kind === 'new_customer') {
      const r = await api.get<{ leads: Lead[] }>('/leads?limit=200')
      return r.leads.map((l) => ({ id: l.id, name: l.name, service: l.service, phone: l.phone }))
    }
    const r = await api.get<{ clients: Client[] }>('/clients?old=1&limit=200')
    return r.clients.map((c) => ({ id: c.id, name: c.name, service: c.last_job, phone: c.phone }))
  }

  const showItem = async (args: Record<string, unknown>) => {
    const kind = String(args.kind)
    const query = String(args.query ?? ''), latin = String(args.query_latin ?? '')
    setBusy('finding')
    if (kind === 'screen') {
      const route = resolveScreen(query, latin)
      if (!route) return { status: 'none' }
      navigate(route); flashDone()
      return { status: 'one', name: route }
    }
    if (!(kind in ROUTE_OF)) return { error: 'kind must be order, new_customer, old_customer or screen' }
    const cands = await lookup(kind as Kind)
    const r = matchItems(cands, query, latin)
    if (r.status === 'one') {
      const hit = r.matches[0]
      voiceFocus.set({ id: hit.id, kind: kind as Kind, name: hit.name, asked: [...linesRef.current].reverse().find((l) => l.who === 'user')?.text ?? '', answer: '', at: Date.now() })
      navigate(`${ROUTE_OF[kind as Kind]}?highlight=${encodeURIComponent(hit.id)}`)
      flashDone()
      return { status: 'one', name: hit.name }
    }
    setBusy(null)
    if (r.status === 'many') return { status: 'many', options: r.matches.slice(0, 4).map((m) => [m.name, m.service].filter(Boolean).join(', ')) }
    return { status: 'none' }
  }

  const saveWalkIn = async (a: Record<string, unknown>) => {
    setBusy('saving')
    const catalogue = services.current
    const said = String(a.service ?? '').toLowerCase()
    const service = catalogue.find((s) => said && (s.name.toLowerCase().includes(said) || said.includes(s.name.toLowerCase())))?.name ?? (String(a.service ?? '') || catalogue[0]?.name || t('askTapli.noWork'))
    const amount = Number(a.amount_paise) > 0 ? formatMoney(Number(a.amount_paise)) : ''
    const notes = [a.notes, amount].filter(Boolean).join(' · ')
    try {
      const date = typeof a.date === 'string' && a.date >= new Date().toISOString().slice(0, 10) ? a.date : undefined
      const lead = await api.post<Lead>('/leads', { name: a.name, phone: a.phone, service, notes: notes || undefined, event_date: date })
      for (const k of ['leads', 'stats', 'tasks', 'clients']) void qc.invalidateQueries({ queryKey: [k] })
      voiceFocus.set({ id: lead.id, kind: 'new_customer', name: lead.name, asked: '', answer: '', at: Date.now() })
      navigate(`/leads?highlight=${encodeURIComponent(lead.id)}`)
      flashDone()
      return { result: 'ok' }
    } catch {
      setBusy(null)
      return { error: 'Could not save. Say it did not save.' }
    }
  }

  const begin = () => {
    stop(); setLines([]); setError(null)
    if (!VOICE_ADDRESS) return
    agent.current = new VoiceAgent(VOICE_ADDRESS, {
      onState: setState,
      onLines: setLines,
      onError: (k) => setError(k),
      onToolRequest: async ({ name, args }) => (name === 'show_item' ? showItem(args) : name === 'save_lead' ? saveWalkIn(args) : { error: 'unknown tool' }),
    }, 'assistant')
    void agent.current.start()
  }

  const openSheet = () => { setOpen(true); begin() }
  // the Ask Tapli bar under the header asks for the same sheet
  useEffect(() => {
    const on = () => { if (!agent.current) { setOpen(true); begin() } }
    window.addEventListener(ASK_TAPLI_OPEN, on)
    return () => window.removeEventListener(ASK_TAPLI_OPEN, on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const closeSheet = () => { stop(); speech.stop(); setOpen(false) }

  const status: Status = busy ?? (state === 'connecting' ? 'connecting' : state === 'thinking' ? 'thinking' : state === 'speaking' ? 'speaking' : 'listening')
  const listening = open && state !== 'idle' && !busy
  const working = status === 'connecting' || status === 'thinking' || status === 'finding' || status === 'saving'

  return (
    <>
      {open && (
        <section
          aria-label={t('askTapli.title')}
          className="fixed inset-x-3 bottom-[84px] z-50 rounded-2xl border border-ink-100 bg-white p-4 shadow-lg md:inset-x-auto md:bottom-8 md:right-8 md:w-[380px]"
        >
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white transition-shadow', listening ? 'ring-4 ring-amber-500' : 'ring-0')}>
              <Mic className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-brand text-md font-semibold text-navy-900">{t('askTapli.title')}</p>
              <p role="status" className="flex items-center gap-2 text-base text-muted">
                {keyless ? (speech.listening ? t('askTapli.status.listening') : 'Dictate a lead') : error ? '' : t(`askTapli.status.${status}`)}
                {!error && working && <ThinkingDots />}
              </p>
            </div>
            <Button variant="secondary" onClick={closeSheet}><Square className="h-5 w-5" aria-hidden="true" /> {t('askTapli.stop')}</Button>
          </div>
          {!keyless && <Button variant="secondary" onClick={() => { stop(); setKeyless(true) }}>Use browser dictation</Button>}
          {keyless && <form className="mt-3 grid gap-2" onSubmit={async (event) => {
            event.preventDefault()
            if (savingLead.current) return
            savingLead.current = true
            setSaveError('')
            try {
              const result = await saveWalkIn({ ...draft, notes: transcript })
              if ('error' in result) { setSaveError('Lead could not be saved. Check the phone number and try again.'); return }
              speak(t('askTapli.leadSaved', { defaultValue: 'Lead saved' }))
              setDraft({ name: '', phone: '', service: '' })
              setTranscript('')
              setOpen(false)
            } finally { savingLead.current = false }
          }}>
            {!VOICE_ADDRESS && <p className="text-base text-muted">Gemini Live: Key not set</p>}
            <Button type="button" disabled={!speech.supported} onClick={speech.listening ? speech.stop : speech.start}>
              {speech.listening ? 'Stop listening' : 'Start microphone'}
            </Button>
            {speech.problem && <p role="alert">{speech.problem}</p>}
            {!speech.supported && <p role="status">Open http://localhost:8080 in desktop Google Chrome to use the microphone. This browser does not provide speech recognition.</p>}
            <label>Transcript<textarea className="block w-full rounded border p-2" value={transcript} onChange={(e) => parseTranscript(e.target.value)} /></label>
            {(['name', 'phone', 'service'] as const).map((field) =>
              <label key={field}>{field}<input className="block w-full rounded border p-2" type={field === 'phone' ? 'tel' : 'text'} required
                value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: e.target.value })} /></label>)}
            {saveError && <p role="alert">{saveError}</p>}
            <Button disabled={busy === 'saving'} type="submit">Confirm lead</Button>
          </form>}
          {!keyless && error && <p role="alert" className="mt-2 text-md font-medium text-error">{error === 'mic' ? t('askTapli.micBlocked') : t(`autovoice.live.err.${error === 'server' ? 'connect' : error}`)}</p>}
          {!keyless && (lines.length > 0 ? (
            <ul className="mt-3 flex max-h-28 flex-col gap-1.5 overflow-y-auto" aria-label={t('askTapli.title')}>
              {lines.slice(-4).map((l) => (
                <li key={l.id} className={cn('max-w-[90%] rounded-xl px-3 py-1.5 text-base text-navy-900', l.who === 'user' ? 'self-end bg-blue-50' : 'self-start bg-surface-2')}>{l.text}</li>
              ))}
            </ul>
          ) : !error && <p className="mt-3 text-base text-muted">{t('askTapli.hint')}</p>)}
        </section>
      )}
    </>
  )
}
