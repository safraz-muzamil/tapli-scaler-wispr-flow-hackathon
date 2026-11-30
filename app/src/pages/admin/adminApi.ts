// Talks to the owner's admin API. The token lives only in this tab (sessionStorage): close the tab and it is gone.
// It is never put in the address bar, in localStorage, or in a cookie.
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
const KEY = 'tapli.admin'

interface Saved { token: string; exp: number }

const read = (): Saved | null => { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; return v && v.exp > Date.now() ? v : null } catch { return null } }
export const adminSignedIn = () => !!read()
export const adminSignOut = () => { try { sessionStorage.removeItem(KEY) } catch { /* private mode */ } }
export const adminAvailable = () => !!BASE

export class AdminError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message) }
}

async function call<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
  if (!BASE) throw new AdminError(0, 'The admin portal needs the real API. This site is running on built-in demo data.')
  const saved = read()
  const res = await fetch(`${BASE}/mouadh${path}`, {
    method, credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(saved ? { Authorization: `Bearer ${saved.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (raw) { if (!res.ok) throw new AdminError(res.status, 'Could not download'); return (await res.blob()) as T }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    // the portal answers "not found" to anyone without a valid token, so a 404 on a signed-in tab means the session ended
    if (res.status === 404 && path !== '/login') { const alive = await fetch(`${BASE}/mouadh/me`, { credentials: 'omit', cache: 'no-store', headers: saved ? { Authorization: `Bearer ${saved.token}` } : {} }).then((r) => r.ok).catch(() => false); if (!alive) { adminSignOut(); throw new AdminError(401, 'Your admin session ended. Please sign in again.', 'ended') } }
    throw new AdminError(res.status, json.error ?? 'Something went wrong', json.code)
  }
  return json as T
}

export async function adminLogin(email: string, password: string, code: string) {
  const r = await call<{ token: string; expires_at: string }>('POST', '/login', { email, password, code })
  try { sessionStorage.setItem(KEY, JSON.stringify({ token: r.token, exp: new Date(r.expires_at).getTime() })) } catch { /* private mode: this visit only */ }
}

export const adminGet = <T,>(path: string) => call<T>('GET', path)
export const adminDelete = <T,>(path: string) => call<T>('DELETE', path)
export const adminDownload = (path: string) => call<Blob>('GET', path, undefined, true)

// ---- shapes the API returns
export interface Visitor {
  id: string; visitor_id: string; started_at: string; last_seen_at: string; duration_s: number; live: boolean
  device: string; region: string | null; city: string | null; os: string | null; os_version: string | null; browser: string | null; browser_version: string | null; country: string | null; language: string | null
  source: string; referrer: string | null; referrer_host: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null
  entry_path: string | null; pages: number; events: number; is_new_visitor: boolean; is_bot: boolean; account_kind: 'guest' | 'vendor' | null; level: string
  viewport_w: number | null; screen: string | null; timezone: string | null; has_replay: boolean; storage_bytes?: number
}
export interface LiveVisitor extends Visitor { current_path: string | null; last_action: { type: string; label: string | null; at: string } | null }
export interface Bucket { label: string; n: number }
export interface Overview {
  range: string; bots_hidden: number; hourly: boolean
  kpis: { live_now: number; sessions: number; visitors: number; new_visitors: number; returning_visitors: number; avg_duration_s: number; bounce_rate: number; pages_per_session: number }
  series: { t: string; n: number }[]
  devices: Bucket[]; os: Bucket[]; browsers: Bucket[]; sources: Bucket[]; referrers: Bucket[]; campaigns: Bucket[]; countries: Bucket[]; languages: Bucket[]; entry_pages: Bucket[]; screens: Bucket[]; accounts: Bucket[]
  funnel: { step: string; n: number }[]; top_actions: Bucket[]; top_pages: Bucket[]; errors: { message: string; n: number }[]
}
export interface SessionDetail {
  session: Visitor; user_agent: string | null
  events: { id: number; at: string; type: string; path: string | null; label: string | null; data: Record<string, unknown> | null }[]
  visits_by_same_browser: { id: string; started_at: string; this: boolean }[]
}
export interface Accounts { total: number; new_7d: number; new_30d: number; with_orders: number; signups_by_day: { day: string; n: number }[]; recent: { id: string; business_name: string; email: string; phone: string; joined: string; customers: number; orders: number }[] }
export interface System {
  uptime_s: number; environment: string; commit: string | null
  services: Record<string, boolean>; data: { sessions: number; events: number; recordings_mb: number; keep_days: number; keep_recordings_days: number }
  checks: { name: string; ok: boolean; hint: string }[]
}
export interface Insights {
  range: string; total: number; located: number; with_city?: number; returning_share: number
  compare: { sessions: number; sessions_before: number; visitors: number; visitors_before: number }
  countries: Bucket[]; regions: Bucket[]; cities: Bucket[]
  live_places: { id: string; place: string; device: string; source: string }[]
  pins: { lat: number; lon: number; n: number; label: string }[]
  hours: Bucket[]; weekdays: Bucket[]
  sources: { source: string; visits: number; visitors: number; tried_demo: number; signed_up: number; avg_s: number }[]
  languages_picked: Bucket[]
}
export interface SecurityReport { id: number; at: string; level: 'ok' | 'watch' | 'alert'; headline: string; trigger: string; findings: { level: string; title: string; detail: string }[]; stats: Record<string, number> }
export interface SecurityState { latest: SecurityReport | null; history: { id: number; at: string; level: 'ok' | 'watch' | 'alert'; headline: string; trigger: string }[]; every_hours: number }
export const adminPost = <T,>(path: string, body: unknown = {}) => call<T>('POST', path, body)
export interface IgnoredDevice { id: number; kind: 'visitor' | 'network'; note: string | null; created_at: string }
export interface Person {
  key: string; visitor: string; visits: number; first_seen: string; last_seen: string; live: boolean; total_s: number; actions: number; pages: number
  device: string; os: string | null; os_version: string | null; browser: string | null; browser_version: string | null; city: string | null; region: string | null; country: string | null
  first_source: string; sources: string[]; account_kind: 'guest' | 'vendor' | null; is_bot: boolean; storage_bytes: number
  list: { id: string; started_at: string; duration_s: number; entry_path: string | null; source: string; events: number; live: boolean; has_replay: boolean; account_kind: 'guest' | 'vendor' | null }[]
}
export interface ServerHealth {
  hours: number; beats: number; availability_pct: number; downtime_s: number; last_beat_ago_s: number | null
  downtime: { from: string; to: string; seconds: number; kind: 'down' | 'restart' }[]
  requests: number; errors: number; error_rate_pct: number; avg_ms: number; p95_ms: number; max_ms: number; db_ms: number; lag_ms: number
  series: { t: string; reqs: number; errors: number; avg_ms: number; p95_ms: number; db_ms: number }[]
  slow_routes: { route: string; n: number; avg_ms: number; max_ms: number; errors: number }[]
  now: { uptime_s: number; memory_mb: number; heap_mb: number; node: string; restarts_in_range: number }
  storage: { used_bytes: number; limit_bytes: number; tables: { name: string; bytes: number }[] }
  commit: string | null
}
export interface AuditEntry { at: string; kind: string; who: string | null; detail: string | null }
