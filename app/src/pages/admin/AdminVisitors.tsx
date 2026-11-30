import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronRight, Download, Globe, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { adminDelete, adminDownload, adminGet, adminPost, AdminError, type IgnoredDevice, type Person, type SessionDetail, type Visitor } from './adminApi'
import { Card, DeviceIcon, Loading, Pill, Problem, ago, bytes, duration, kindPill, systemOf, when } from './parts'
import { ReplayPlayer } from './ReplayPlayer'
import { myVisitorId, setTrackingOff } from '@/lib/analytics'

const PAGE = 30

export function AdminVisitors() {
  const [status, setStatus] = useState<'all' | 'live' | 'past'>('all')
  const [device, setDevice] = useState(''); const [account, setAccount] = useState(''); const [q, setQ] = useState(''); const [bots, setBots] = useState(false)
  const [range, setRange] = useState('30d'); const [offset, setOffset] = useState(0)
  const [view, setView] = useState<'visits' | 'people'>('visits')
  const [data, setData] = useState<{ total: number; sessions: Visitor[]; storage?: { visitors_bytes: number; recordings_bytes: number } } | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const query = new URLSearchParams({ status, range, limit: String(PAGE), offset: String(offset), ...(device ? { device } : {}), ...(account ? { account } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(bots ? { bots: '1' } : {}) }).toString()

  useEffect(() => {
    let stop = false
    const load = () => adminGet<{ total: number; sessions: Visitor[]; storage?: { visitors_bytes: number; recordings_bytes: number } }>(`/sessions?${query}`).then((d) => { if (!stop) { setData(d); setError('') } }).catch((e) => { if (!stop) setError(e instanceof Error ? e.message : 'Could not load') })
    void load()
    const id = window.setInterval(() => { if (!document.hidden) void load() }, 10_000)
    return () => { stop = true; window.clearInterval(id) }
  }, [query])

  const download = async () => {
    const blob = await adminDownload(`/sessions.csv?${query}`)
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tapli-visitors.csv'; a.click(); URL.revokeObjectURL(a.href)
  }
  const reset = () => { setOffset(0); setPicked(new Set()) }
  const onPage = data?.sessions.map((s) => s.id) ?? []
  const allPicked = onPage.length > 0 && onPage.every((id) => picked.has(id))
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(onPage))
  const removePicked = async () => {
    if (!picked.size || !window.confirm(`Delete ${picked.size} visit${picked.size > 1 ? 's' : ''} and everything stored about ${picked.size > 1 ? 'them' : 'it'}? This cannot be undone.`)) return
    try {
      const r = await adminPost<{ deleted: number }>('/sessions/bulk-delete', { ids: [...picked] })
      setNote(`Deleted ${r.deleted} visit${r.deleted === 1 ? '' : 's'}.`); setPicked(new Set())
      const d = await adminGet<NonNullable<typeof data>>(`/sessions?${query}`); setData(d)
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not delete') }
  }
  const sel = 'h-11 rounded-sm border border-ink-200 bg-white px-3 text-md text-navy-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-brand text-2xl font-semibold text-navy-900">Visitors</h1>
        <Button variant="secondary" size="sm" onClick={() => void download()}><Download className="h-5 w-5" aria-hidden="true" /> Download as spreadsheet</Button>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div role="group" aria-label="Show" className="flex gap-1">
            {(['all', 'live', 'past'] as const).map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); reset() }} className={cn('min-h-[44px] rounded-xl px-4 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600', status === s ? 'bg-blue-600 text-white' : 'bg-surface text-navy-800 ring-1 ring-ink-200')}>{s === 'all' ? 'All visits' : s === 'live' ? 'On now' : 'Past'}</button>)}
          </div>
          <label className="grid gap-1 text-base text-muted">Device<select className={sel} value={device} onChange={(e) => { setDevice(e.target.value); reset() }}><option value="">Any</option><option value="mobile">Phone</option><option value="desktop">Computer</option><option value="tablet">Tablet</option></select></label>
          <label className="grid gap-1 text-base text-muted">Who<select className={sel} value={account} onChange={(e) => { setAccount(e.target.value); reset() }}><option value="">Anyone</option><option value="guest">Tried the demo</option><option value="vendor">Real account</option><option value="none">Just looked</option></select></label>
          <label className="grid gap-1 text-base text-muted">When<select className={sel} value={range} onChange={(e) => { setRange(e.target.value); reset() }}><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option></select></label>
          <label className="grid min-w-[200px] flex-1 gap-1 text-base text-muted">Search (system, browser, website, page)<input className={cn(inputClass, 'h-11')} value={q} onChange={(e) => { setQ(e.target.value); reset() }} placeholder="e.g. linkedin, Android, Safari" /></label>
          <div role="group" aria-label="How to list" className="flex gap-1">
            {([['visits', 'Each visit'], ['people', 'Group by visitor']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setOffset(0); setPicked(new Set()) }} className={cn('min-h-[44px] rounded-xl px-4 text-md font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600', view === v ? 'bg-navy-900 text-white' : 'bg-surface text-navy-800 ring-1 ring-ink-200')}>{l}</button>)}
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-md text-navy-800"><input type="checkbox" className="h-5 w-5" checked={bots} onChange={(e) => { setBots(e.target.checked); reset() }} /> Show robots</label>
        </div>
      </Card>

      <IgnoreDevice onDone={() => { setOffset(0); setPicked(new Set()) }} />

      {view === 'people' ? <PeopleView query={query.replace(/&?limit=\d+/, '').replace(/&?offset=\d+/, '')} offset={offset} setOffset={setOffset} /> : error && !data ? <Problem error={error} /> : !data ? <Loading what="Loading visitors" /> : data.sessions.length === 0 ? (
        <p className="rounded-md border border-dashed border-ink-300 bg-surface/60 px-4 py-10 text-center text-md text-muted">No visits match. Try a wider time range.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-ink-200 bg-white px-4 py-3 text-md">
            {data.storage && <p className="text-navy-900"><span className="text-muted">Space used by visitors: </span><b>{bytes(data.storage.visitors_bytes)}</b><span className="text-muted"> (recordings before compression: </span>{bytes(data.storage.recordings_bytes)}<span className="text-muted">)</span></p>}
            <p className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-muted" role="status">{note || (picked.size ? `${picked.size} selected` : 'Tick visits to delete them')}</span>
              {picked.size > 0 && <><Button variant="secondary" size="sm" onClick={() => setPicked(new Set())}>Clear</Button><Button size="sm" className="bg-error text-white hover:bg-error" onClick={() => void removePicked()}><Trash2 className="h-5 w-5" aria-hidden="true" /> Delete {picked.size} selected</Button></>}
            </p>
          </div>
          <div tabIndex={0} role="region" aria-label="Visitors table" className="overflow-x-auto rounded-md border border-ink-200 bg-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
            <table className="w-full min-w-[1100px] text-left text-md">
              <thead className="border-b border-ink-200 bg-surface text-base text-muted">
                <tr>
                  <th scope="col" className="w-12 px-4 py-3"><label className="flex min-h-[44px] min-w-[44px] items-center justify-center"><input type="checkbox" className="h-5 w-5" checked={allPicked} onChange={toggleAll} aria-label="Select all visits on this page" /></label></th>
                  {['Started', 'Time here', 'Device and system', 'Place', 'Came from', 'First page', 'Actions', 'Who', 'Space'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.sessions.map((v) => (
                  <tr key={v.id} className={cn('hover:bg-surface/60', picked.has(v.id) && 'bg-blue-50')}>
                    <td className="px-4 py-3"><label className="flex min-h-[44px] min-w-[44px] items-center justify-center"><input type="checkbox" className="h-5 w-5" checked={picked.has(v.id)} onChange={() => toggle(v.id)} aria-label={`Select the visit from ${when(v.started_at)}`} /></label></td>
                    <td className="px-4 py-3"><Link to={`/mouadh/visitors/${v.id}`} className="inline-flex min-h-[44px] flex-col justify-center font-medium text-blue-700 underline-offset-2 hover:underline">{when(v.started_at)}<span className="text-base font-normal text-muted">{v.live ? 'on now' : ago(v.started_at)}</span></Link></td>
                    <td className="px-4 py-3 tabular-nums">{v.live ? <Pill tone="green">live</Pill> : duration(v.duration_s)}</td>
                    <td className="px-4 py-3"><span className="flex items-center gap-2"><DeviceIcon device={v.device} className="text-ink-700" /><span>{systemOf(v)}</span></span></td>
                    <td className="px-4 py-3">{[v.city, v.region].filter(Boolean).join(', ') || v.country || '—'}</td>
                    <td className="px-4 py-3">{v.source}{v.referrer_host && v.referrer_host.toLowerCase() !== v.source.toLowerCase() ? <span className="block text-base text-muted">{v.referrer_host}</span> : null}{v.utm_campaign ? <span className="block text-base text-muted">campaign: {v.utm_campaign}</span> : null}</td>
                    <td className="px-4 py-3 font-mono text-base">{v.entry_path}</td>
                    <td className="px-4 py-3 tabular-nums">{v.events}{v.has_replay ? <Pill tone="blue">recorded</Pill> : null}</td>
                    <td className="px-4 py-3"><span className="flex flex-wrap gap-1">{v.is_new_visitor ? <Pill tone="amber">New</Pill> : <Pill>Returning</Pill>}{kindPill(v.account_kind)}{v.is_bot ? <Pill tone="red">Robot</Pill> : null}</span></td>
                    <td className="px-4 py-3 tabular-nums text-muted">{v.storage_bytes ? bytes(v.storage_bytes) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-md text-muted">Showing {offset + 1} to {offset + data.sessions.length} of {data.total}</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</Button>
              <Button variant="secondary" size="sm" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Older</Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}


/** The owner's own phone and computer: stop counting them from now on, and delete what they already left. */
function IgnoreDevice({ onDone }: { onDone: () => void }) {
  const [net, setNet] = useState(false)
  const [msg, setMsg] = useState('')
  const [list, setList] = useState<IgnoredDevice[]>([])
  const load = () => adminGet<{ devices: IgnoredDevice[] }>('/ignored').then((d) => setList(d.devices)).catch(() => undefined)
  useEffect(() => { void load() }, [])
  const ignore = async () => {
    if (!window.confirm(`Stop counting this device from now on, and delete its old visits${net ? ' and every visit from this internet connection' : ''}? This cannot be undone.`)) return
    try {
      const r = await adminPost<{ deleted: number }>('/ignore-device', { visitor_id: myVisitorId(), also_network: net })
      setTrackingOff(true) // this browser stops at once; the server also refuses it if the setting is ever cleared
      setMsg(`Done. ${r.deleted} old visit${r.deleted === 1 ? '' : 's'} deleted, and this device is not counted any more.`); await load(); onDone()
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not do that') }
  }
  const unignore = async (id: number) => { await adminDelete(`/ignored/${id}`).catch(() => undefined); await load() }
  return (
    <details className="rounded-md border border-ink-200 bg-white px-4 py-3">
      <summary className="min-h-[44px] cursor-pointer text-md font-medium text-blue-700">Do not count my own device{list.length ? ` (${list.length} ignored)` : ''}</summary>
      <div className="space-y-3 pt-2">
        <p className="text-md text-muted">Press the button on the phone or computer you want left out. It deletes every visit this browser has made so far and stops counting it from now on. Do it once on each of your devices.</p>
        <label className="flex min-h-[44px] items-start gap-2 text-md text-navy-800"><input type="checkbox" className="mt-1 h-5 w-5" checked={net} onChange={(e) => setNet(e.target.checked)} /> Also ignore this whole internet connection. Use only on your own home or office Wi-Fi, never on mobile data, because other people can share a mobile address.</label>
        <Button onClick={() => void ignore()}>Ignore this device and delete its visits</Button>
        {msg && <p role="status" className="rounded-sm bg-surface px-3 py-2 text-md text-navy-900">{msg}</p>}
        {list.length > 0 && <ul className="divide-y divide-ink-100">{list.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-2 py-1.5 text-md"><span className="text-navy-900">{d.kind === 'visitor' ? 'A browser' : 'An internet connection'}</span><span className="text-base text-muted">added {when(d.created_at)}</span><Button variant="secondary" size="sm" className="ml-auto" onClick={() => void unignore(d.id)}>Count it again<span className="sr-only"> ({d.kind})</span></Button></li>)}</ul>}
      </div>
    </details>
  )
}

/** The same person (the same browser) kept together: one row per visitor, with their visits underneath. */
function PeopleView({ query, offset, setOffset }: { query: string; offset: number; setOffset: (n: number) => void }) {
  const PAGE_P = 30
  const [data, setData] = useState<{ total: number; visitors: Person[]; storage: { visitors_bytes: number; recordings_bytes: number } } | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const url = `/visitors?${query}&limit=${PAGE_P}&offset=${offset}`
  useEffect(() => {
    let stop = false
    const load = () => adminGet<NonNullable<typeof data>>(url).then((d) => { if (!stop) { setData(d); setError('') } }).catch((e) => { if (!stop) setError(e instanceof Error ? e.message : 'Could not load') })
    void load(); const id = window.setInterval(() => { if (!document.hidden) void load() }, 15_000)
    return () => { stop = true; window.clearInterval(id) }
  }, [url])
  if (error && !data) return <Problem error={error} />
  if (!data) return <Loading what="Grouping visitors" />
  if (data.visitors.length === 0) return <p className="rounded-md border border-dashed border-ink-300 bg-surface/60 px-4 py-10 text-center text-md text-muted">No visits match. Try a wider time range.</p>
  const keys = data.visitors.map((v) => v.key), allPicked = keys.every((k) => picked.has(k))
  const flip = (set: Set<string>, k: string) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); return n }
  const removePicked = async () => {
    const visits = data.visitors.filter((v) => picked.has(v.key)).reduce((a, v) => a + v.visits, 0)
    if (!picked.size || !window.confirm(`Delete ${picked.size} visitor${picked.size > 1 ? 's' : ''} with all ${visits} of their visits? This cannot be undone.`)) return
    try { const r = await adminPost<{ deleted: number }>('/sessions/bulk-delete', { visitor_keys: [...picked] }); setNote(`Deleted ${r.deleted} visit${r.deleted === 1 ? '' : 's'}.`); setPicked(new Set()); setData(await adminGet<NonNullable<typeof data>>(url)) } catch (e) { setNote(e instanceof Error ? e.message : 'Could not delete') }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-ink-200 bg-white px-4 py-3 text-md">
        <p className="text-navy-900"><span className="text-muted">Space used by visitors: </span><b>{bytes(data.storage.visitors_bytes)}</b><span className="text-muted"> (recordings before compression: </span>{bytes(data.storage.recordings_bytes)}<span className="text-muted">)</span></p>
        <p className="ml-auto flex flex-wrap items-center gap-2"><span className="text-muted" role="status">{note || (picked.size ? `${picked.size} selected` : 'Visits from the same browser are kept together')}</span>
          {picked.size > 0 && <><Button variant="secondary" size="sm" onClick={() => setPicked(new Set())}>Clear</Button><Button size="sm" className="bg-error text-white hover:bg-error" onClick={() => void removePicked()}><Trash2 className="h-5 w-5" aria-hidden="true" /> Delete {picked.size} visitor{picked.size > 1 ? 's' : ''}</Button></>}</p>
      </div>
      <div tabIndex={0} role="region" aria-label="Visitors grouped by person" className="overflow-x-auto rounded-md border border-ink-200 bg-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
        <table className="w-full min-w-[1000px] text-left text-md">
          <thead className="border-b border-ink-200 bg-surface text-base text-muted">
            <tr><th scope="col" className="w-12 px-4 py-3"><label className="flex min-h-[44px] min-w-[44px] items-center justify-center"><input type="checkbox" className="h-5 w-5" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(keys))} aria-label="Select all visitors on this page" /></label></th>
              {['Visitor', 'Visits', 'Last seen', 'Time in total', 'Device and system', 'Place', 'Came from', 'Actions', 'Space'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          {data.visitors.map((v) => {
            const isOpen = open.has(v.key)
            return (
              <tbody key={v.key} className="divide-y divide-ink-100 border-t border-ink-100 first:border-t-0">
                <tr className={cn('hover:bg-surface/60', picked.has(v.key) && 'bg-blue-50')}>
                  <td className="px-4 py-3"><label className="flex min-h-[44px] min-w-[44px] items-center justify-center"><input type="checkbox" className="h-5 w-5" checked={picked.has(v.key)} onChange={() => setPicked((p) => flip(p, v.key))} aria-label={`Select visitor ${v.visitor}`} /></label></td>
                  <td className="px-4 py-3"><button type="button" aria-expanded={isOpen} onClick={() => setOpen((o) => flip(o, v.key))} className="flex min-h-[44px] items-center gap-2 rounded-sm text-left font-medium text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">{isOpen ? <ChevronDown className="h-5 w-5" aria-hidden="true" /> : <ChevronRight className="h-5 w-5" aria-hidden="true" />}<span className="font-mono text-base">{v.visitor}</span></button>
                    <span className="flex flex-wrap gap-1 pl-7">{v.visits > 1 ? <Pill tone="blue">Came back</Pill> : <Pill tone="amber">New</Pill>}{kindPill(v.account_kind)}{v.is_bot ? <Pill tone="red">Robot</Pill> : null}{v.live ? <Pill tone="green">live</Pill> : null}</span></td>
                  <td className="px-4 py-3 tabular-nums"><b>{v.visits}</b></td>
                  <td className="px-4 py-3">{when(v.last_seen)}<span className="block text-base text-muted">{v.live ? 'on now' : ago(v.last_seen)}</span></td>
                  <td className="px-4 py-3 tabular-nums">{duration(v.total_s)}</td>
                  <td className="px-4 py-3"><span className="flex items-center gap-2"><DeviceIcon device={v.device} className="text-ink-700" /><span>{systemOf(v)}</span></span></td>
                  <td className="px-4 py-3">{[v.city, v.region].filter(Boolean).join(', ') || v.country || '—'}</td>
                  <td className="px-4 py-3">{v.first_source}{v.sources.length > 1 ? <span className="block text-base text-muted">also {v.sources.filter((s) => s !== v.first_source).join(', ')}</span> : null}</td>
                  <td className="px-4 py-3 tabular-nums">{v.actions}</td>
                  <td className="px-4 py-3 tabular-nums text-muted">{bytes(v.storage_bytes)}</td>
                </tr>
                {isOpen && (
                  <tr><td />
                    <td colSpan={9} className="bg-surface/60 px-4 py-3">
                      <p className="mb-1 text-base text-muted">First seen {when(v.first_seen)}. {v.visits > v.list.length ? `Showing the latest ${v.list.length} of ${v.visits} visits.` : ''}</p>
                      <ul className="divide-y divide-ink-100">{v.list.map((x) => <li key={x.id}><Link to={`/mouadh/visitors/${x.id}`} className="flex min-h-[44px] flex-wrap items-center gap-x-4 gap-y-1 py-2 text-md hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"><span className="font-medium text-blue-700">{when(x.started_at)}</span><span className="tabular-nums text-muted">{x.live ? 'on now' : duration(x.duration_s)}</span><span className="font-mono text-base">{x.entry_path}</span><span className="text-muted">from {x.source}</span><span className="tabular-nums text-muted">{x.events} actions</span>{x.has_replay ? <Pill tone="blue">recorded</Pill> : null}</Link></li>)}</ul>
                    </td></tr>
                )}
              </tbody>
            )
          })}
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-md text-muted">Showing {offset + 1} to {offset + data.visitors.length} of {data.total} visitors</p>
        <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_P))}>Newer</Button><Button variant="secondary" size="sm" disabled={offset + PAGE_P >= data.total} onClick={() => setOffset(offset + PAGE_P)}>Older</Button></div>
      </div>
    </>
  )
}

const describe = (e: SessionDetail['events'][number]) => {
  switch (e.type) {
    case 'pageview': return `Opened ${e.path}`
    case 'click': return `Tapped “${e.label ?? '…'}”`
    case 'submit': return 'Sent a form'
    case 'language': return `Changed the language to ${e.label}`
    case 'error': return `Hit an error: ${String((e.data as { message?: string } | null)?.message ?? '')}`
    case 'visibility': return e.label === 'hidden' ? 'Went to another tab or app' : 'Came back to the page'
    case 'guest': return 'Opened the demo (Continue as Guest)'
    case 'signup': return 'Signed up'
    case 'login': return 'Signed in'
    case 'logout': return 'Signed out'
    default: return e.type
  }
}

export function AdminVisitor() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [d, setD] = useState<SessionDetail | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setD(null); setError('')
    adminGet<SessionDetail>(`/sessions/${id}`).then(setD).catch((e) => setError(e instanceof AdminError && e.status === 404 ? 'This visit was not found. It may have been deleted.' : e instanceof Error ? e.message : 'Could not load'))
  }, [id])

  const remove = async () => {
    if (!window.confirm('Delete everything stored about this visit? This cannot be undone.')) return
    await adminDelete(`/sessions/${id}`).catch(() => undefined)
    nav('/mouadh/visitors')
  }
  if (error) return <div className="space-y-4"><Link to="/mouadh/visitors" className="inline-flex min-h-[44px] items-center gap-2 text-md font-medium text-blue-700"><ArrowLeft className="h-5 w-5" aria-hidden="true" /> All visitors</Link><Problem error={error} /></div>
  if (!d) return <Loading what="Loading this visit" />
  const s = d.session, t0 = new Date(d.events[0]?.at ?? s.started_at).getTime()
  const row = (k: string, v: string | number | null | undefined) => v ? <div className="flex justify-between gap-4 border-b border-ink-100 py-2 text-md last:border-0"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-navy-900">{v}</dd></div> : null

  return (
    <div className="space-y-6">
      <Link to="/mouadh/visitors" className="inline-flex min-h-[44px] items-center gap-2 text-md font-medium text-blue-700"><ArrowLeft className="h-5 w-5" aria-hidden="true" /> All visitors</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 font-brand text-2xl font-semibold text-navy-900"><DeviceIcon device={s.device} className="h-7 w-7 text-blue-700" />{systemOf(s)}</h1>
        <div className="flex flex-wrap items-center gap-2">{s.live && <Pill tone="green">on the site now</Pill>}{s.is_new_visitor ? <Pill tone="amber">New visitor</Pill> : <Pill>Returning</Pill>}{kindPill(s.account_kind)}</div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card title="About this visit">
          <dl>
            {row('Started', when(s.started_at))}{row('Time on site', duration(s.duration_s))}{row('Device', s.device)}{row('Operating system', `${s.os ?? ''} ${s.os_version ?? ''}`.trim())}{row('Browser', `${s.browser ?? ''} ${s.browser_version ?? ''}`.trim())}
            {row('Screen', s.screen)}{row('Window width', s.viewport_w ? `${s.viewport_w}px` : null)}{row('Language', s.language)}{row('Time zone', s.timezone)}{row('Place', [s.city, s.region].filter(Boolean).join(', '))}{row('Country', s.country)}
            {row('Came from', s.source)}{row('Website', s.referrer_host)}{row('Link they used', s.referrer)}{row('Campaign', s.utm_campaign)}{row('Medium', s.utm_medium)}{row('First page', s.entry_path)}{row('Pages seen', s.pages)}{row('Actions', s.events)}
            {row('Visitor id', s.visitor_id)}
          </dl>
          {d.visits_by_same_browser.length > 1 && (
            <div className="mt-4"><h3 className="mb-1 text-md font-semibold text-navy-900">Other visits from this browser</h3>
              <ul className="space-y-1">{d.visits_by_same_browser.filter((x) => !x.this).slice(0, 6).map((x) => <li key={x.id}><Link className="inline-flex min-h-[44px] items-center text-md text-blue-700 underline-offset-2 hover:underline" to={`/mouadh/visitors/${x.id}`}>{when(x.started_at)}</Link></li>)}</ul></div>
          )}
          <Button variant="secondary" size="sm" className="mt-4 text-error" onClick={() => void remove()}><Trash2 className="h-5 w-5" aria-hidden="true" /> Delete this visit</Button>
        </Card>

        <div className="min-w-0 space-y-6">
          <Card title="Watch what they did">
            {s.level !== 'full' ? <p className="text-md text-muted">Screens are not recorded for this visit: it was on a customer's link or a real account, where only page names are kept.</p> : <ReplayPlayer id={s.id} />}
          </Card>
          <Card title={`Step by step (${d.events.length})`}>
            {d.events.length === 0 ? <p className="text-md text-muted">No actions recorded.</p> : (
              <ol className="relative space-y-0 border-l-2 border-ink-200 pl-5">
                {d.events.map((e) => (
                  <li key={e.id} className="relative pb-4 last:pb-0">
                    <span aria-hidden="true" className={cn('absolute -left-[27px] top-1.5 h-3 w-3 rounded-full ring-4 ring-white', e.type === 'error' ? 'bg-error' : e.type === 'click' ? 'bg-blue-600' : e.type === 'pageview' ? 'bg-navy-800' : 'bg-amber-500')} />
                    <p className="text-md text-navy-900"><span className="mr-2 inline-block min-w-[52px] font-mono text-base text-muted">+{duration(Math.max(0, Math.round((new Date(e.at).getTime() - t0) / 1000)))}</span>{describe(e)}</p>
                    {e.type !== 'pageview' && e.path ? <p className="ml-[60px] flex items-center gap-1 text-base text-muted"><Globe className="h-3.5 w-3.5" aria-hidden="true" /> on {e.path}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>
          {d.user_agent && <Card title="Browser details"><p className="break-all font-mono text-base text-muted">{d.user_agent}</p></Card>}
        </div>
      </div>
    </div>
  )
}
