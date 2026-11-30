import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, AlertTriangle, ChevronRight, MousePointerClick } from 'lucide-react'
import { cn } from '@/lib/utils'
import { adminGet, type LiveVisitor, type Overview } from './adminApi'
import { Bars, Card, DeviceIcon, Loading, Pill, Problem, ago, duration, systemOf } from './parts'

const RANGES = [['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days']] as const

/** Poll an admin endpoint every few seconds, without piling up requests when the server is slow. */
export function usePoll<T>(path: string, everyMs: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => { try { setData(await adminGet<T>(path)); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Could not load') } }, [path])
  useEffect(() => {
    let stop = false, busy = false
    const tick = async () => { if (busy || stop || document.hidden) return; busy = true; await load(); busy = false }
    void load()
    const id = window.setInterval(tick, everyMs)
    return () => { stop = true; window.clearInterval(id) }
  }, [load, everyMs])
  return { data, error, reload: load }
}

function Kpi({ label, value, hint, live }: { label: string; value: string | number; hint?: string; live?: boolean }) {
  return (
    <div className="rounded-md border border-ink-200 bg-white p-4 shadow-sm">
      <dt className="flex items-center gap-2 text-md text-muted">{live && <span aria-hidden="true" className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-60" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-600" /></span>}{label}</dt>
      <dd className="mt-1 font-brand text-3xl font-semibold tabular-nums text-navy-900">{value}{hint && <span className="block font-sans text-base font-normal text-muted">{hint}</span>}</dd>
    </div>
  )
}

function LivePanel() {
  const { data, error } = usePoll<{ count: number; visitors: LiveVisitor[] }>('/live', 5000)
  return (
    <Card title={`On the site right now${data ? `: ${data.count}` : ''}`} action={<span className="text-base text-muted">updates every 5 seconds</span>}>
      {error && !data ? <Problem error={error} /> : !data ? <Loading what="Looking for visitors" /> : data.visitors.length === 0 ? <p className="text-md text-muted">Nobody is here at this moment.</p> : (
        <ul className="divide-y divide-ink-100">
          {data.visitors.map((v) => (
            <li key={v.id}>
              <Link to={`/mouadh/visitors/${v.id}`} className="flex min-h-[64px] flex-wrap items-center gap-x-4 gap-y-1 rounded-sm px-1 py-3 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
                <DeviceIcon device={v.device} className="text-blue-700" />
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-md font-medium text-navy-900">{systemOf(v)}</p>
                  <p className="truncate text-base text-muted">from {v.source}{v.country ? ` · ${v.country}` : ''} · on {v.current_path ?? '/'} · {duration(v.duration_s)} here</p>
                </div>
                <p className="flex items-center gap-1.5 text-base text-navy-800"><MousePointerClick className="h-4 w-4 text-ink-600" aria-hidden="true" />{v.last_action ? `${v.last_action.type}${v.last_action.label ? `: ${v.last_action.label}` : ''} · ${ago(v.last_action.at)}` : 'just arrived'}</p>
                <ChevronRight className="h-5 w-5 text-ink-600" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function TimeChart({ o }: { o: Overview }) {
  const max = Math.max(...o.series.map((s) => s.n), 1)
  const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', o.hourly ? { hour: 'numeric', hour12: true } : { day: 'numeric', month: 'short' })
  const every = Math.ceil(o.series.length / 8)
  return (
    <Card title={o.hourly ? 'Visits per hour' : 'Visits per day'}>
      <div role="img" aria-label={`Bar chart of visits. Busiest ${o.hourly ? 'hour' : 'day'} had ${max} visits.`} className="flex h-40 items-end gap-1">
        {o.series.map((s) => (
          <div key={s.t} className="group flex h-full min-w-0 flex-1 flex-col justify-end" title={`${fmt(s.t)}: ${s.n}`}>
            <div className={cn('w-full rounded-t-sm', s.n ? 'bg-blue-600' : 'bg-ink-100')} style={{ height: `${s.n ? Math.max(4, (s.n / max) * 100) : 2}%` }} />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-2 flex gap-1 text-sm text-muted">{o.series.map((s, i) => <span key={s.t} className="min-w-0 flex-1 truncate text-center">{i % every === 0 ? fmt(s.t) : ''}</span>)}</div>
      <table className="sr-only"><caption>Visits over time</caption><tbody>{o.series.map((s) => <tr key={s.t}><th scope="row">{fmt(s.t)}</th><td>{s.n}</td></tr>)}</tbody></table>
    </Card>
  )
}

export default function AdminOverview() {
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('7d')
  const { data: o, error, reload } = usePoll<Overview>(`/overview?range=${range}`, 30_000)
  const k = o?.kpis
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-brand text-2xl font-semibold text-navy-900">Overview</h1>
        <div role="group" aria-label="Time range" className="flex flex-wrap gap-2">
          {RANGES.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={range === v} onClick={() => setRange(v)} className={cn('min-h-[44px] rounded-xl px-4 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600', range === v ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-navy-800 ring-1 ring-ink-200 hover:bg-surface')}>{l}</button>
          ))}
        </div>
      </div>

      <LivePanel />

      {error && !o ? <Problem error={error} retry={reload} /> : !o || !k ? <Loading what="Loading numbers" /> : (
        <>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi live label="On the site now" value={k.live_now} />
            <Kpi label="Visitors" value={k.visitors} hint={`${k.sessions} visits`} />
            <Kpi label="New / returning" value={`${k.new_visitors} / ${k.returning_visitors}`} />
            <Kpi label="Time on site" value={duration(k.avg_duration_s)} hint="average per visit" />
            <Kpi label="Left straight away" value={`${k.bounce_rate}%`} hint="looked at one page only" />
            <Kpi label="Pages per visit" value={k.pages_per_session} />
            <Kpi label="Robots hidden" value={o.bots_hidden} hint="search engines and tools" />
            <Kpi label="Errors seen" value={o.errors.reduce((a, e) => a + e.n, 0)} hint="in visitors' browsers" />
          </dl>

          <TimeChart o={o} />

          <Card title="From landing page to sign-up">
            <ol className="space-y-2">
              {o.funnel.map((f, i) => {
                const top = o.funnel[0].n || 1, prev = i ? o.funnel[i - 1].n : f.n
                return (
                  <li key={f.step} className="relative overflow-hidden rounded-sm bg-surface">
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-blue-100" style={{ width: `${Math.max(2, (f.n / top) * 100)}%` }} />
                    <span className="relative flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-md">
                      <span className="font-medium text-navy-900">{i + 1}. {f.step}</span>
                      <span className="tabular-nums text-navy-800">{f.n}<span className="ml-2 text-base text-muted">{Math.round((f.n / top) * 100)}% of visits{i ? ` · ${prev ? Math.round((f.n / prev) * 100) : 0}% of the step before` : ''}</span></span>
                    </span>
                  </li>
                )
              })}
            </ol>
          </Card>

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            <Card title="Devices"><Bars rows={o.devices} /></Card>
            <Card title="Operating systems"><Bars rows={o.os} /></Card>
            <Card title="Browsers"><Bars rows={o.browsers} /></Card>
            <Card title="Where they came from"><Bars rows={o.sources} /></Card>
            <Card title="Referral websites"><Bars rows={o.referrers} empty="No other website sent anyone yet." /></Card>
            <Card title="Your tagged links (utm_campaign)"><Bars rows={o.campaigns} empty="None yet. Add ?utm_campaign=name to a link you share." /></Card>
            <Card title="Countries"><Bars rows={o.countries} empty="Not known on this server." /></Card>
            <Card title="Language of the browser"><Bars rows={o.languages} /></Card>
            <Card title="Screen sizes"><Bars rows={o.screens} /></Card>
            <Card title="First page they saw"><Bars rows={o.entry_pages} /></Card>
            <Card title="Most visited pages"><Bars rows={o.top_pages} /></Card>
            <Card title="Who they were"><Bars rows={o.accounts} /></Card>
          </div>

          <Card title="Buttons people tap most" action={<Pill tone="blue"><Activity className="h-3.5 w-3.5" aria-hidden="true" />landing page and demo only</Pill>}>
            <Bars rows={o.top_actions.map((a) => ({ label: a.label, n: a.n }))} empty="No taps recorded yet." />
          </Card>

          {o.errors.length > 0 && (
            <Card title="Errors in visitors' browsers" action={<Pill tone="red"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />fix these first</Pill>}>
              <Bars rows={o.errors.map((e) => ({ label: e.message || '(no message)', n: e.n }))} />
            </Card>
          )}
        </>
      )}
    </div>
  )
}
