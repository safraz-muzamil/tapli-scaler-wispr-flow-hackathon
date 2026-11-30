import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, Play, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { adminGet } from './adminApi'
import { Loading, Problem, duration } from './parts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rep = any

/**
 * Plays back what a visitor saw on the landing page or in the guest demo. It rebuilds the page from the recording
 * inside a sandboxed frame (no scripts run), so nothing a visitor's page contained can act in the admin portal.
 */
export function ReplayPlayer({ id }: { id: string }) {
  const host = useRef<HTMLDivElement>(null)
  const rep = useRef<Rep>(null)
  const size = useRef({ w: 0, h: 0 })
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle')
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(2)
  const [skip, setSkip] = useState(true)
  const [pos, setPos] = useState(0)
  const [total, setTotal] = useState(0)

  const fit = useCallback(() => {
    const r = rep.current, h = host.current
    if (!r || !h || !size.current.w) return
    const scale = Math.min(1, h.clientWidth / size.current.w)
    r.wrapper.style.transform = `scale(${scale})`
    r.wrapper.style.transformOrigin = 'top left'
    h.style.height = `${Math.round(size.current.h * scale)}px`
  }, [])

  useEffect(() => () => { try { rep.current?.destroy() } catch { /* already gone */ } rep.current = null }, [id])
  useEffect(() => {
    const el = host.current; if (!el || state !== 'ready') return
    const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect()
  }, [state, fit])
  useEffect(() => {
    if (state !== 'ready') return
    const t = window.setInterval(() => { const r = rep.current; if (r) setPos(Math.min(total, r.getCurrentTime())) }, 250)
    return () => window.clearInterval(t)
  }, [state, total])

  const load = async () => {
    setState('loading'); setError('')
    try {
      const { events } = await adminGet<{ events: { type: number; data: { width?: number; height?: number } }[] }>(`/sessions/${id}/replay`)
      if (events.length < 2) { setState('empty'); return }
      const [{ Replayer }] = await Promise.all([import('rrweb'), import('rrweb/dist/style.css')])
      const meta = events.find((e) => e.type === 4)?.data
      size.current = { w: meta?.width ?? 1280, h: meta?.height ?? 800 }
      if (!host.current) return
      host.current.innerHTML = ''
      const r = new Replayer(events as never, { root: host.current, speed, skipInactive: skip, mouseTail: { strokeStyle: '#2547E8', lineWidth: 3 }, showWarning: false, triggerFocus: false })
      rep.current = r
      setTotal(r.getMetaData().totalTime)
      setState('ready'); fit()
      r.on('finish', () => setPlaying(false))
      r.play(); setPlaying(true)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the recording'); setState('error') }
  }

  const toggle = () => { const r = rep.current; if (!r) return; if (playing) { r.pause(); setPlaying(false) } else { r.play(pos >= total ? 0 : r.getCurrentTime()); setPlaying(true) } }
  const seek = (t: number) => { const r = rep.current; if (!r) return; setPos(t); if (playing) r.play(t); else r.pause(t) }
  const changeSpeed = (s: number) => { setSpeed(s); rep.current?.setConfig({ speed: s }) }
  const changeSkip = (v: boolean) => { setSkip(v); rep.current?.setConfig({ skipInactive: v }) }

  return (
    <div>
      {state === 'idle' && (
        <Button onClick={load}><Video className="h-5 w-5" aria-hidden="true" /> Load the screen recording</Button>
      )}
      {state === 'loading' && <Loading what="Rebuilding the page from the recording" />}
      {state === 'empty' && <p className="rounded-md border border-dashed border-ink-300 bg-surface/60 px-4 py-8 text-center text-md text-muted">No screen recording for this visit. Recordings exist only for the landing page and the guest demo, and only when the visitor's browser allowed it.</p>}
      {state === 'error' && <Problem error={error} retry={load} />}
      <div className={cn(state === 'ready' ? 'block' : 'hidden')}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={toggle}>{playing ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}{playing ? 'Pause' : 'Play'}</Button>
          <div role="group" aria-label="Speed" className="flex gap-1">
            {[1, 2, 4, 8].map((s) => <button key={s} type="button" aria-pressed={speed === s} onClick={() => changeSpeed(s)} className={cn('min-h-[44px] min-w-[44px] rounded-sm px-3 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600', speed === s ? 'bg-blue-600 text-white' : 'bg-surface text-navy-800 ring-1 ring-ink-200')}>{s}x</button>)}
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-md text-navy-800"><input type="checkbox" checked={skip} onChange={(e) => changeSkip(e.target.checked)} className="h-5 w-5" /> Skip the quiet parts</label>
          <span className="ml-auto tabular-nums text-md text-muted">{duration(Math.round(pos / 1000))} / {duration(Math.round(total / 1000))}</span>
        </div>
        <input type="range" aria-label="Position in the recording" min={0} max={Math.max(1, total)} value={pos} onChange={(e) => seek(Number(e.target.value))} className="mb-3 w-full" />
        <div className="overflow-hidden rounded-md border border-ink-200 bg-surface-2"><div ref={host} className="relative w-full" /></div>
      </div>
    </div>
  )
}
