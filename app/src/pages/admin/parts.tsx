import type { ReactNode } from 'react'
import { Monitor, Smartphone, Tablet, Bot } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Bucket, Visitor } from './adminApi'

export const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1_048_576 ? `${(n / 1024).toFixed(n < 10_240 ? 1 : 0)} KB` : n < 1_073_741_824 ? `${(n / 1_048_576).toFixed(n < 10_485_760 ? 1 : 0)} MB` : `${(n / 1_073_741_824).toFixed(2)} GB`)

export const duration = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`)

export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 10) return 'just now'
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86_400)} d ago`
}

export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })

export function DeviceIcon({ device, className }: { device: string; className?: string }) {
  const I = device === 'mobile' ? Smartphone : device === 'tablet' ? Tablet : device === 'bot' ? Bot : Monitor
  return <I className={cn('h-5 w-5', className)} aria-hidden="true" />
}

export const systemOf = (v: Pick<Visitor, 'os' | 'os_version' | 'browser' | 'browser_version'>) =>
  `${v.os ?? 'Unknown'}${v.os_version ? ' ' + v.os_version : ''} · ${v.browser ?? 'Unknown'}${v.browser_version ? ' ' + v.browser_version : ''}`

export function Card({ title, children, className, action }: { title?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn('rounded-md border border-ink-200 bg-white p-5 shadow-sm', className)}>
      {(title || action) && <div className="mb-3 flex items-center justify-between gap-2">{title && <h2 className="font-brand text-lg font-semibold text-navy-900">{title}</h2>}{action}</div>}
      {children}
    </section>
  )
}

/** A list with a bar behind each line. Plain text is always there; the bar only helps the eye. */
export function Bars({ rows, empty = 'Nothing yet.', total }: { rows: Bucket[]; empty?: string; total?: number }) {
  if (!rows.length) return <p className="text-md text-muted">{empty}</p>
  const sum = total ?? rows.reduce((a, r) => a + r.n, 0)
  const max = Math.max(...rows.map((r) => r.n), 1)
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="relative overflow-hidden rounded-sm bg-surface">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-sm bg-blue-100" style={{ width: `${Math.max(3, (r.n / max) * 100)}%` }} />
          <span className="relative flex items-center justify-between gap-3 px-3 py-2 text-md">
            <span className="min-w-0 truncate font-medium text-navy-900" title={r.label}>{r.label}</span>
            <span className="shrink-0 tabular-nums text-navy-800">{r.n}{sum ? <span className="ml-2 text-base text-muted">{Math.round((r.n / sum) * 100)}%</span> : null}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Pill({ children, tone = 'grey' }: { children: ReactNode; tone?: 'grey' | 'green' | 'blue' | 'amber' | 'red' }) {
  const t = { grey: 'bg-ink-100 text-ink-700', green: 'bg-[#D1FAE5] text-[#065F46]', blue: 'bg-blue-100 text-blue-700', amber: 'bg-amber-100 text-amber-800', red: 'bg-[#FEE2E2] text-[#991B1B]' }[tone]
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-0.5 text-sm font-medium', t)}>{children}</span>
}

export const kindPill = (k: Visitor['account_kind']) => (k === 'guest' ? <Pill tone="blue">Tried the demo</Pill> : k === 'vendor' ? <Pill tone="green">Real account</Pill> : <Pill>Just looked</Pill>)

export function Loading({ what = 'Loading' }: { what?: string }) {
  return <p role="status" className="rounded-md border border-dashed border-ink-300 bg-surface/60 px-4 py-10 text-center text-md text-muted">{what}…</p>
}

export function Problem({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-4 text-md text-[#991B1B]">
      {error}{retry && <button type="button" onClick={retry} className="ml-3 inline-flex min-h-[44px] items-center font-semibold underline">Try again</button>}
    </div>
  )
}
