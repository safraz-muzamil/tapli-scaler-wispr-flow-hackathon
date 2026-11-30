import { useState } from 'react'
import { CheckCircle2, ShieldAlert, ShieldCheck, Trash2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { adminDelete, adminPost, type Accounts, type AuditEntry, type SecurityReport, type SecurityState, type ServerHealth, type System } from './adminApi'
import { Bars, Card, Loading, Pill, Problem, bytes, duration, when } from './parts'
import { cn } from '@/lib/utils'
import { usePoll } from './AdminOverview'

export function AdminAccounts() {
  const { data, error, reload } = usePoll<Accounts>('/accounts', 60_000)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  if (error && !data) return <Problem error={error} retry={reload} />
  if (!data) return <Loading what="Loading accounts" />
  const stat = (label: string, v: number) => <div className="rounded-md border border-ink-200 bg-white p-4 shadow-sm"><dt className="text-md text-muted">{label}</dt><dd className="mt-1 font-brand text-3xl font-semibold tabular-nums text-navy-900">{v}</dd></div>
  const rows = data.recent.filter((r) => !q.trim() || `${r.business_name} ${r.email} ${r.phone}`.toLowerCase().includes(q.trim().toLowerCase()))
  const remove = async (r: Accounts['recent'][number]) => {
    if (!window.confirm(`Delete "${r.business_name}" (${r.email}) for good?\n\nThis also deletes their ${r.customers} customers and ${r.orders} orders. It cannot be undone.`)) return
    setBusy(r.id); setMsg('')
    try { await adminDelete(`/accounts/${r.id}`); setMsg(`Deleted ${r.business_name}.`); await reload() } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not delete') } finally { setBusy('') }
  }
  return (
    <div className="space-y-6">
      <h1 className="font-brand text-2xl font-semibold text-navy-900">Accounts</h1>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stat('Shops signed up', data.total)}{stat('Joined in 7 days', data.new_7d)}{stat('Joined in 30 days', data.new_30d)}{stat('Added an order', data.with_orders)}
      </dl>
      <Card title="Sign-ups per day"><Bars rows={data.signups_by_day.map((d) => ({ label: d.day, n: d.n }))} empty="No sign-ups yet." /></Card>
      <Card title="Shops">
        <label className="mb-3 grid gap-1 text-base text-muted">Search by shop name, email or phone<input className="h-11 rounded-sm border border-ink-200 bg-white px-3 text-md text-navy-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {msg && <p role="status" className="mb-3 rounded-sm bg-surface px-3 py-2 text-md text-navy-800">{msg}</p>}
        {rows.length === 0 ? <p className="text-md text-muted">{data.recent.length ? 'No shop matches.' : 'No one has signed up yet.'}</p> : (
          <div tabIndex={0} role="region" aria-label="Shops" className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
            <table className="w-full min-w-[760px] text-left text-md">
              <thead className="border-b border-ink-200 text-base text-muted"><tr>{['Shop', 'Email', 'Phone', 'Joined', 'Customers', 'Orders', ''].map((h, i) => <th key={i} scope="col" className="px-3 py-2 font-medium">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
              <tbody className="divide-y divide-ink-100">{rows.map((r) => <tr key={r.id}><td className="px-3 py-2 font-medium text-navy-900">{r.business_name}</td><td className="break-all px-3 py-2">{r.email}</td><td className="px-3 py-2 tabular-nums">{r.phone}</td><td className="px-3 py-2">{when(r.joined)}</td><td className="px-3 py-2 tabular-nums">{r.customers}</td><td className="px-3 py-2 tabular-nums">{r.orders}</td><td className="px-3 py-2 text-right"><Button variant="secondary" size="sm" className="text-error" disabled={busy === r.id} onClick={() => void remove(r)}><Trash2 className="h-5 w-5" aria-hidden="true" /> Delete<span className="sr-only"> {r.business_name}</span></Button></td></tr>)}</tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-base text-muted">You can see each shop&apos;s contact details here and delete a shop with everything in it. Deleting is permanent and is saved in the sign-in history. The shared demo shop cannot be deleted.</p>
      </Card>
    </div>
  )
}

const LEVEL = { ok: { tone: 'green', label: 'All clear' }, watch: { tone: 'amber', label: 'Keep an eye' }, alert: { tone: 'red', label: 'Possible attack' } } as const

/** The attack check: runs by itself every 2 hours, and any time you press the button. */
function AttackWatch() {
  const sec = usePoll<SecurityState>('/security', 60_000)
  const [running, setRunning] = useState(false)
  const [err, setErr] = useState('')
  const run = async () => {
    setRunning(true); setErr('')
    try { await adminPost<{ report: SecurityReport }>('/security/run'); await sec.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'Could not run the check') } finally { setRunning(false) }
  }
  const l = sec.data?.latest ?? null
  const STAT_NAMES: [string, string][] = [['owner_wrong', 'Wrong tries on your login'], ['login_fails', 'Wrong shop sign-ins'], ['login_fails_top', 'Most from one address'], ['signups', 'Sign-up tries'], ['signups_top', 'Most from one address'], ['rate_limited', 'Turned away for speed'], ['visits', 'Real visits'], ['bot_visits', 'Robot visits'], ['visits_top_address', 'Most visits, one address'], ['visits_usual', 'Usual visits per 2 hours']]
  return (
    <Card
      title="Attack watch"
      action={<Button size="sm" onClick={() => void run()} disabled={running}>{l?.level === 'alert' ? <ShieldAlert className="h-5 w-5" aria-hidden="true" /> : <ShieldCheck className="h-5 w-5" aria-hidden="true" />}{running ? 'Checking…' : 'Check now'}</Button>}
    >
      {sec.error && !sec.data ? <Problem error={sec.error} retry={sec.reload} /> : !sec.data ? <Loading what="Loading the report" /> : !l ? (
        <p className="text-md text-muted">No report yet. The first one is written a minute after the server starts, then every {sec.data.every_hours} hours. Press Check now to run one.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3"><Pill tone={LEVEL[l.level].tone}>{LEVEL[l.level].label}</Pill><p className="text-md font-medium text-navy-900">{l.headline}</p></div>
          <p className="mt-1 text-base text-muted">{when(l.at)} · {l.trigger === 'manual' ? 'run by you' : 'automatic, every 2 hours'} · looks at the last 2 hours</p>
          <ul className="mt-3 divide-y divide-ink-100">
            {l.findings.map((f, i) => (
              <li key={i} className="flex items-start gap-3 py-3">
                {f.level === 'ok' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" aria-hidden="true" /> : <ShieldAlert className={`mt-0.5 h-5 w-5 shrink-0 ${f.level === 'alert' ? 'text-error' : 'text-amber-700'}`} aria-hidden="true" />}
                <div><p className="text-md font-medium text-navy-900">{f.title}<span className="sr-only">{f.level === 'ok' ? ': fine' : f.level === 'alert' ? ': possible attack' : ': keep an eye'}</span></p><p className="text-md text-muted">{f.detail}</p></div>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-md sm:grid-cols-3">
            {STAT_NAMES.filter(([k]) => k in l.stats).map(([k, name]) => <div key={k} className="flex justify-between gap-2 border-b border-ink-100 py-1"><dt className="text-muted">{name}</dt><dd className="tabular-nums font-medium text-navy-900">{l.stats[k]}</dd></div>)}
          </dl>
          {sec.data.history.length > 0 && (
            <details className="mt-4"><summary className="min-h-[44px] cursor-pointer text-md font-medium text-blue-700">Earlier reports ({sec.data.history.length})</summary>
              <ul className="mt-2 divide-y divide-ink-100">{sec.data.history.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-2 py-2 text-md"><Pill tone={LEVEL[h.level].tone}>{LEVEL[h.level].label}</Pill><span className="text-navy-900">{h.headline}</span><span className="ml-auto text-base text-muted">{when(h.at)}</span></li>)}</ul>
            </details>
          )}
        </>
      )}
      {err && <div className="mt-3"><Problem error={err} /></div>}
    </Card>
  )
}

const HOURS = [[1, 'Last hour'], [24, 'Last 24 hours'], [168, 'Last 7 days']] as const
const speedWord = (ms: number) => (ms === 0 ? 'no requests yet' : ms < 200 ? 'fast' : ms < 600 ? 'fine' : ms < 1500 ? 'slowish' : 'slow')
const speedTone = (ms: number) => (ms < 600 ? 'green' : ms < 1500 ? 'amber' : 'red') as 'green' | 'amber' | 'red'
const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`)
const age = (s: number) => (s < 120 ? `${s} seconds` : s < 7200 ? `${Math.round(s / 60)} minutes` : s < 172_800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86_400)} days`)

/** How fast the server answers, whether it was ever down, and how much space it uses. */
function ServerHealthCard() {
  const [hours, setHours] = useState<(typeof HOURS)[number][0]>(24)
  const { data: d, error, reload } = usePoll<ServerHealth>(`/server?hours=${hours}`, 30_000)
  const pct = d ? Math.min(100, Math.round((d.storage.used_bytes / d.storage.limit_bytes) * 1000) / 10) : 0
  const maxP = d ? Math.max(...d.series.map((x) => x.p95_ms), 1) : 1
  const tile = (label: string, value: string, hint?: string, tone?: 'green' | 'amber' | 'red') => (
    <div className="rounded-md border border-ink-200 bg-white p-4"><dt className="text-md text-muted">{label}</dt><dd className="mt-1 font-brand text-2xl font-semibold tabular-nums text-navy-900">{value}{hint && <span className={cn('mt-0.5 block font-sans text-base font-normal', tone === 'red' ? 'text-error' : tone === 'amber' ? 'text-amber-800' : 'text-muted')}>{hint}</span>}</dd></div>
  )
  return (
    <Card
      title="Server health"
      action={<div role="group" aria-label="Time range" className="flex flex-wrap gap-1">{HOURS.map(([h, l]) => <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(h)} className={cn('min-h-[44px] rounded-xl px-3 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600', hours === h ? 'bg-blue-600 text-white' : 'bg-surface text-navy-800 ring-1 ring-ink-200')}>{l}</button>)}</div>}
    >
      {error && !d ? <Problem error={error} retry={reload} /> : !d ? <Loading what="Measuring the server" /> : (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {tile('Uptime', `${d.availability_pct}%`, d.beats ? (d.downtime_s ? `down for ${age(d.downtime_s)}` : 'no downtime') : 'not enough data yet', d.availability_pct < 99 ? 'amber' : 'green')}
            {tile('Answer speed (average)', d.requests ? fmtMs(d.avg_ms) : '—', speedWord(d.requests ? d.avg_ms : 0), speedTone(d.avg_ms))}
            {tile('Slowest 5% of answers', d.requests ? fmtMs(d.p95_ms) : '—', d.requests ? `slowest ever ${fmtMs(d.max_ms)}` : undefined)}
            {tile('Errors', `${d.error_rate_pct}%`, `${d.errors} of ${d.requests} requests`, d.error_rate_pct >= 5 ? 'red' : d.error_rate_pct >= 1 ? 'amber' : undefined)}
            {tile('Database reply', fmtMs(d.db_ms), d.db_ms < 50 ? 'fast' : d.db_ms < 300 ? 'fine' : 'slow', d.db_ms < 300 ? undefined : 'amber')}
            {tile('Server busy-ness', fmtMs(d.lag_ms), d.lag_ms < 50 ? 'relaxed' : d.lag_ms < 200 ? 'a little busy' : 'overloaded', d.lag_ms < 200 ? undefined : 'red')}
            {tile('Memory', `${d.now.memory_mb} MB`, `${d.now.heap_mb} MB in use by the code`)}
            {tile('Running for', age(d.now.uptime_s), `${d.now.node}${d.commit ? ` · version ${d.commit}` : ''}`)}
          </dl>

          <section aria-labelledby="speed-h">
            <h3 id="speed-h" className="mb-2 font-brand text-lg font-semibold text-navy-900">Speed over time <span className="text-base font-normal text-muted">(slowest 5% of answers, per {hours > 48 ? 'day' : 'hour'})</span></h3>
            {d.series.length === 0 || d.requests === 0 ? <p className="text-md text-muted">{d.series.length === 0 ? 'No readings yet. The server saves one every minute.' : 'No requests measured in this period yet.'}</p> : (
              <>
                <div role="img" aria-label={`Bar chart of how slow the slowest answers were. The worst was ${fmtMs(maxP)}.`} className="flex h-32 items-end gap-1">
                  {d.series.map((x) => <div key={x.t} title={`${new Date(x.t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric' })}: ${fmtMs(x.p95_ms)} (${x.reqs} requests)`} className="flex h-full min-w-0 flex-1 flex-col justify-end"><div className={cn('w-full rounded-t-sm', x.p95_ms < 600 ? 'bg-blue-600' : x.p95_ms < 1500 ? 'bg-amber-500' : 'bg-error')} style={{ height: `${Math.max(4, (x.p95_ms / maxP) * 100)}%` }} /></div>)}
                </div>
                <table className="sr-only"><caption>Slowest answers over time</caption><tbody>{d.series.map((x) => <tr key={x.t}><th scope="row">{x.t}</th><td>{fmtMs(x.p95_ms)}</td></tr>)}</tbody></table>
              </>
            )}
          </section>

          <section aria-labelledby="down-h">
            <h3 id="down-h" className="mb-2 font-brand text-lg font-semibold text-navy-900">Downtime</h3>
            {d.downtime.length === 0 ? <p className="text-md text-muted">{d.beats ? 'The server was running the whole time.' : 'No readings yet.'}</p> : (
              <ul className="divide-y divide-ink-100">{d.downtime.map((x) => <li key={x.from} className="flex flex-wrap items-center gap-2 py-2.5 text-md"><Pill tone={x.kind === 'restart' ? 'amber' : 'red'}>{x.kind === 'restart' ? 'Restarted' : 'Was away'}</Pill><span className="font-medium text-navy-900">about {age(x.seconds)}</span><span className="ml-auto text-base text-muted">{when(x.from)} to {when(x.to)}</span></li>)}</ul>
            )}
            <p className="mt-2 text-base text-muted">Downtime is any stretch when the server saved no reading. That covers crashes, redeploys and a free host putting it to sleep. It cannot see a problem with the website itself, only the server. {d.now.restarts_in_range > 0 ? `${d.now.restarts_in_range} restart${d.now.restarts_in_range > 1 ? 's' : ''} in this period.` : ''} {d.last_beat_ago_s !== null && d.last_beat_ago_s > 150 ? `Last reading was ${age(d.last_beat_ago_s)} ago.` : ''}</p>
          </section>

          <section aria-labelledby="store-h">
            <h3 id="store-h" className="mb-2 font-brand text-lg font-semibold text-navy-900">Storage used</h3>
            <p className="text-md text-navy-900"><b>{bytes(d.storage.used_bytes)}</b> <span className="text-muted">of {bytes(d.storage.limit_bytes)} ({pct}%)</span> {pct >= 90 ? <Pill tone="red">almost full</Pill> : pct >= 70 ? <Pill tone="amber">filling up</Pill> : <Pill tone="green">plenty of room</Pill>}</p>
            <div role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-2 h-3 overflow-hidden rounded-full bg-ink-100"><div className={cn('h-full rounded-full', pct >= 90 ? 'bg-error' : pct >= 70 ? 'bg-amber-500' : 'bg-blue-600')} style={{ width: `${Math.max(1, pct)}%` }} /></div>
            <p className="mt-1 text-base text-muted">The limit is what your database plan allows. Change it with STORAGE_LIMIT_MB on the server.</p>
            <ul className="mt-3 space-y-1.5">
              {d.storage.tables.map((t) => (
                <li key={t.name} className="relative overflow-hidden rounded-sm bg-surface">
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-sm bg-blue-100" style={{ width: `${Math.max(2, (t.bytes / Math.max(1, d.storage.tables[0].bytes)) * 100)}%` }} />
                  <span className="relative flex items-center justify-between gap-3 px-3 py-1.5 text-md"><span className="min-w-0 truncate font-medium text-navy-900">{t.name}</span><span className="shrink-0 tabular-nums text-navy-800">{bytes(t.bytes)}</span></span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="slow-h">
            <h3 id="slow-h" className="mb-2 font-brand text-lg font-semibold text-navy-900">Slowest pages and actions <span className="text-base font-normal text-muted">(since the server last started)</span></h3>
            {d.slow_routes.length === 0 ? <p className="text-md text-muted">No requests yet.</p> : (
              <div tabIndex={0} role="region" aria-label="Slowest routes" className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
                <table className="w-full min-w-[480px] text-left text-md">
                  <thead className="border-b border-ink-200 text-base text-muted"><tr>{['What', 'Times', 'Average', 'Slowest', 'Errors'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-ink-100">{d.slow_routes.map((r) => <tr key={r.route}><td className="break-all px-3 py-2 font-mono text-base">{r.route}</td><td className="px-3 py-2 tabular-nums">{r.n}</td><td className="px-3 py-2 tabular-nums">{fmtMs(r.avg_ms)}</td><td className="px-3 py-2 tabular-nums">{fmtMs(r.max_ms)}</td><td className="px-3 py-2 tabular-nums">{r.errors}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </Card>
  )
}

const SERVICES: [keyof System['services'], string][] = [
  ['guest_login', 'Try the demo (guest)'], ['analytics', 'Visitor tracking'], ['call_assistant_ready', 'AI Receptionist voice'], ['payments_ready', 'Payment links'], ['missed_call_webhook', 'Missed-call link'],
]

export function AdminSystem() {
  const sys = usePoll<System>('/system', 30_000)
  const audit = usePoll<{ entries: AuditEntry[] }>('/audit', 60_000)
  const s = sys.data
  return (
    <div className="space-y-6">
      <h1 className="font-brand text-2xl font-semibold text-navy-900">Safety and system</h1>
      <AttackWatch />
      <ServerHealthCard />
      {sys.error && !s ? <Problem error={sys.error} retry={sys.reload} /> : !s ? <Loading what="Checking" /> : (
        <>
          <Card title="Safety checklist" action={<Pill tone={s.checks.every((c) => c.ok) ? 'green' : 'amber'}>{s.checks.filter((c) => c.ok).length} of {s.checks.length} good</Pill>}>
            <ul className="divide-y divide-ink-100">
              {s.checks.map((c) => (
                <li key={c.name} className="flex items-start gap-3 py-3">
                  {c.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" aria-hidden="true" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />}
                  <div><p className="text-md font-medium text-navy-900">{c.name}<span className="sr-only">{c.ok ? ': good' : ': needs attention'}</span></p>{!c.ok && <p className="text-md text-muted">{c.hint}</p>}</div>
                </li>
              ))}
            </ul>
          </Card>
          <div className="grid gap-6 md:grid-cols-2">
            <Card title="What is switched on">
              <ul className="space-y-2">{SERVICES.map(([k, label]) => <li key={k} className="flex items-center justify-between text-md"><span>{label}</span><Pill tone={s.services[k] ? 'green' : 'grey'}>{s.services[k] ? 'On' : 'Off'}</Pill></li>)}</ul>
              <p className="mt-3 text-base text-muted">Server: {s.environment}{s.commit ? ` · version ${s.commit}` : ''} · running for {duration(s.uptime_s)}</p>
            </Card>
            <Card title="What is stored">
              <dl className="space-y-2 text-md">
                <div className="flex justify-between"><dt>Visits</dt><dd className="tabular-nums">{s.data.sessions}</dd></div>
                <div className="flex justify-between"><dt>Actions</dt><dd className="tabular-nums">{s.data.events}</dd></div>
                <div className="flex justify-between"><dt>Screen recordings</dt><dd className="tabular-nums">{s.data.recordings_mb} MB</dd></div>
              </dl>
              <p className="mt-3 text-base text-muted">Visits are deleted after {s.data.keep_days} days. Screen recordings after {s.data.keep_recordings_days} days.</p>
            </Card>
          </div>
        </>
      )}
      <Card title="Sign-in history (last 60)">
        {audit.error && !audit.data ? <Problem error={audit.error} retry={audit.reload} /> : !audit.data ? <Loading /> : audit.data.entries.length === 0 ? <p className="text-md text-muted">Nothing yet.</p> : (
          <div tabIndex={0} role="region" aria-label="Sign-in history" className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
            <table className="w-full min-w-[480px] text-left text-md">
              <thead className="border-b border-ink-200 text-base text-muted"><tr>{['When', 'What happened', 'Who (private code)', 'Details'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-ink-100">{audit.data.entries.map((e, i) => <tr key={i}><td className="px-3 py-2">{when(e.at)}</td><td className="px-3 py-2">{e.kind.replace(/_/g, ' ')}</td><td className="px-3 py-2 font-mono text-base">{e.who?.slice(0, 8) ?? ''}</td><td className="px-3 py-2">{e.detail ?? ''}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
