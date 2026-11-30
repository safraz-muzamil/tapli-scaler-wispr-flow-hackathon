import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Insights } from './adminApi'
import { Bars, Card, DeviceIcon, Loading, Pill, Problem, duration } from './parts'
import { usePoll } from './AdminOverview'

const RANGES = [['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days']] as const

function RangePicker({ value, onChange }: { value: string; onChange: (v: (typeof RANGES)[number][0]) => void }) {
  return (
    <div role="group" aria-label="Time range" className="flex flex-wrap gap-2">
      {RANGES.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cn('min-h-[44px] rounded-xl px-4 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600', value === v ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-navy-800 ring-1 ring-ink-200 hover:bg-surface')}>{l}</button>)}
    </div>
  )
}

function useInsights(initial: (typeof RANGES)[number][0]) {
  const [range, setRange] = useState(initial)
  const q = usePoll<Insights>(`/insights?range=${range}`, 30_000)
  return { range, setRange, ...q }
}

/** Where visitors are, worked out on the server from the network address. Nobody is asked for permission. */
export function AdminLocations() {
  const { range, setRange, data: d, error, reload } = useInsights('30d')
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="font-brand text-2xl font-semibold text-navy-900">Where visitors are</h1><RangePicker value={range} onChange={setRange} /></div>
      {error && !d ? <Problem error={error} retry={reload} /> : !d ? <Loading what="Looking up places" /> : (
        <>
          <p className="rounded-md border border-ink-200 bg-white px-4 py-3 text-md text-muted">
            Places come from each visitor&apos;s network address, checked on your server. Nobody is asked for permission, and the address itself is never saved. It is a good guess: usually the right city on home internet, often only the right state on mobile data. {d.located} of {d.total} visits have a country and {d.with_city ?? 0} have a city. Phones on mobile data (Jio, Airtel and similar) are often placed by country only, and the built-in database cannot place newer IPv6 connections at all.
          </p>
          <Card title={`On the site right now: ${d.live_places.length}`}>
            {d.live_places.length === 0 ? <p className="text-md text-muted">Nobody is here at this moment.</p> : (
              <ul className="divide-y divide-ink-100">{d.live_places.map((p) => <li key={p.id} className="flex items-center gap-3 py-2.5 text-md"><DeviceIcon device={p.device} className="text-blue-700" /><span className="min-w-0 flex-1 truncate font-medium text-navy-900">{p.place}</span><span className="text-base text-muted">from {p.source}</span></li>)}</ul>
            )}
          </Card>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            <Card title="Countries"><Bars rows={d.countries} empty="No places yet. Visits from your own computer have none." /></Card>
            <Card title="States and regions"><Bars rows={d.regions} empty="Not known yet." /></Card>
            <Card title="Cities"><Bars rows={d.cities} empty="Not known yet." /></Card>
          </div>
        </>
      )}
    </div>
  )
}

function Change({ now, before }: { now: number; before: number }) {
  if (!before) return <Pill>new</Pill>
  const p = Math.round(((now - before) / before) * 100)
  const I = p > 0 ? ArrowUpRight : p < 0 ? ArrowDownRight : Minus
  return <Pill tone={p > 0 ? 'green' : p < 0 ? 'red' : 'grey'}><I className="h-3.5 w-3.5" aria-hidden="true" />{p > 0 ? '+' : ''}{p}% <span className="sr-only">compared with the period before</span></Pill>
}

function Columns({ rows, label }: { rows: { label: string; n: number }[]; label: string }) {
  const max = Math.max(...rows.map((r) => r.n), 1)
  return (
    <div>
      <div role="img" aria-label={label} className="flex h-36 items-end gap-1">{rows.map((r) => <div key={r.label} title={`${r.label}: ${r.n}`} className="flex h-full min-w-0 flex-1 flex-col justify-end"><div className={cn('w-full rounded-t-sm', r.n ? 'bg-blue-600' : 'bg-ink-100')} style={{ height: `${r.n ? Math.max(4, (r.n / max) * 100) : 2}%` }} /></div>)}</div>
      <div aria-hidden="true" className="mt-2 flex gap-1 text-sm text-muted">{rows.map((r, i) => <span key={r.label} className="min-w-0 flex-1 truncate text-center">{rows.length > 12 ? (i % 3 === 0 ? r.label.slice(0, 2) : '') : r.label}</span>)}</div>
      <table className="sr-only"><caption>{label}</caption><tbody>{rows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{r.n}</td></tr>)}</tbody></table>
    </div>
  )
}

/** When people come, which links turn into demo users, and what language they pick. */
export function AdminInsights() {
  const { range, setRange, data: d, error, reload } = useInsights('30d')
  const best = d ? [...d.hours].sort((a, b) => b.n - a.n)[0] : null
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="font-brand text-2xl font-semibold text-navy-900">Insights</h1><RangePicker value={range} onChange={setRange} /></div>
      {error && !d ? <Problem error={error} retry={reload} /> : !d ? <Loading what="Working it out" /> : (
        <>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-md border border-ink-200 bg-white p-4 shadow-sm"><dt className="text-md text-muted">Visits</dt><dd className="mt-1 font-brand text-3xl font-semibold tabular-nums text-navy-900">{d.compare.sessions}<span className="mt-1 block"><Change now={d.compare.sessions} before={d.compare.sessions_before} /></span></dd></div>
            <div className="rounded-md border border-ink-200 bg-white p-4 shadow-sm"><dt className="text-md text-muted">Different people</dt><dd className="mt-1 font-brand text-3xl font-semibold tabular-nums text-navy-900">{d.compare.visitors}<span className="mt-1 block"><Change now={d.compare.visitors} before={d.compare.visitors_before} /></span></dd></div>
            <div className="rounded-md border border-ink-200 bg-white p-4 shadow-sm"><dt className="text-md text-muted">Came back</dt><dd className="mt-1 font-brand text-3xl font-semibold tabular-nums text-navy-900">{d.returning_share}%<span className="mt-1 block text-base font-normal text-muted">of visits were returning</span></dd></div>
            <div className="rounded-md border border-ink-200 bg-white p-4 shadow-sm"><dt className="text-md text-muted">Busiest hour</dt><dd className="mt-1 font-brand text-3xl font-semibold tabular-nums text-navy-900">{best && best.n ? best.label : '—'}<span className="mt-1 block text-base font-normal text-muted">Indian time</span></dd></div>
          </dl>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Visits by hour (Indian time)"><Columns rows={d.hours} label="Visits for each hour of the day" /></Card>
            <Card title="Visits by day of the week"><Columns rows={d.weekdays} label="Visits for each day of the week" /></Card>
          </div>
          <Card title="Which links bring people who try the demo">
            {d.sources.length === 0 ? <p className="text-md text-muted">No visits yet.</p> : (
              <div tabIndex={0} role="region" aria-label="Sources" className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
                <table className="w-full min-w-[560px] text-left text-md">
                  <thead className="border-b border-ink-200 text-base text-muted"><tr>{['Came from', 'Visits', 'People', 'Tried the demo', 'Signed up', 'Time here'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-ink-100">{d.sources.map((s) => <tr key={s.source}><td className="px-3 py-2 font-medium text-navy-900">{s.source}</td><td className="px-3 py-2 tabular-nums">{s.visits}</td><td className="px-3 py-2 tabular-nums">{s.visitors}</td><td className="px-3 py-2 tabular-nums">{s.tried_demo} <span className="text-base text-muted">({s.visits ? Math.round((s.tried_demo / s.visits) * 100) : 0}%)</span></td><td className="px-3 py-2 tabular-nums">{s.signed_up}</td><td className="px-3 py-2 tabular-nums">{duration(s.avg_s)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Language people pick"><Bars rows={d.languages_picked} empty="Nobody has picked a language yet." /></Card>
        </>
      )}
    </div>
  )
}
