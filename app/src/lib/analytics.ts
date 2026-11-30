// Visitor analytics: counts visits and shows the owner what visitors did (admin portal only).
//
// What it will NOT do:
//  - run when the browser says "Do Not Track", when the visitor turned tracking off, or on the admin pages
//  - run inside the Phone view preview (a frame), so one visit is not counted twice
//  - read what is typed into any box (inputs are never read; the recording masks every input)
//  - record clicks or the screen once someone is signed in to a real vendor account, or on a customer's link (/b, /q, /o):
//    there only the page name is kept
//  - keep phone numbers or emails that appear in a button's words (the server masks them again)
// The recording runs only on the landing page, the sign-in pages and the guest demo, which hold no real customer data.
import { gaEvent, stopGoogleAnalytics } from './googleAnalytics'

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
const VID_KEY = 'tapli.vid'
const OFF_KEY = 'tapli.noTrack'

type Kind = 'guest' | 'vendor' | 'none'
type Level = 'full' | 'pages'
interface Ev { type: string; path: string; label?: string; data?: Record<string, unknown>; t: number }

let sid = ''
let kind: Kind = 'none'
let level: Level = 'full'
let path = ''
let queue: Ev[] = []
let running = false
let errorsSent = 0
let stopRecording: (() => void) | null = null
let recBuf: unknown[] = []
let recSeq = 0
let recBlocked = false

const safe = <T,>(fn: () => T, fallback: T): T => { try { return fn() } catch { return fallback } }

/** The random id this browser carries, so the owner can tell the server "this one is mine". */
export const myVisitorId = () => safe(() => localStorage.getItem(VID_KEY) ?? '', '')
export const isTrackingOff = () => safe(() => localStorage.getItem(OFF_KEY) === '1', false)
export function setTrackingOff(off: boolean) {
  safe(() => (off ? localStorage.setItem(OFF_KEY, '1') : localStorage.removeItem(OFF_KEY)), undefined)
  if (off) { stop(); stopGoogleAnalytics() }
  else start()
}

const doNotTrack = () => navigator.doNotTrack === '1' || (window as unknown as { doNotTrack?: string }).doNotTrack === '1'
const inFrame = () => safe(() => window.self !== window.top, true)
const isCustomerPage = (p: string) => /^\/(b|q|o)\//.test(p)

/** Where detail may be kept: the landing page, sign-in pages and the guest demo. Never a real vendor's account or a customer's link. */
const levelFor = (p: string, k: Kind): Level => (k === 'vendor' || isCustomerPage(p) ? 'pages' : 'full')

function post(url: string, body: unknown, beacon = false) {
  if (!BASE) return
  const text = JSON.stringify(body)
  // text/plain on purpose: it needs no cross-site pre-check, so tracking never slows a page down
  if (beacon && navigator.sendBeacon?.(`${BASE}${url}`, new Blob([text], { type: 'text/plain;charset=UTF-8' }))) return
  void fetch(`${BASE}${url}`, { method: 'POST', body: text, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: true, credentials: 'omit' }).then(async (r) => {
    if (r.status === 404 && running) { void restart(); return }
    // the owner told the server this device is theirs: stop counting it, and keep it stopped
    if (url === '/t/start' && r.status === 200) { const j = (await r.json().catch(() => null)) as { ignore?: boolean } | null; if (j?.ignore) setTrackingOff(true) }
  }).catch(() => undefined)
}

function push(e: Omit<Ev, 't' | 'path'> & { path?: string }) {
  if (!running) return
  queue.push({ ...e, path: e.path ?? path, t: Date.now() })
  if (queue.length >= 20) flush()
}

function flush(beacon = false) {
  if (!running || !queue.length) return
  const events = queue.splice(0, 40)
  post('/t/events', { sid, level, account_kind: kind, events }, beacon)
  if (queue.length) flush(beacon)
}

// ---------------------------------------------------------------------------------------------- recording
const MAX_CHUNK = 650_000

function sendRecording(beacon = false) {
  if (!recBuf.length || recBlocked) return
  // cut into pieces the server will accept
  while (recBuf.length) {
    let size = 0, n = 0
    while (n < recBuf.length && (n === 0 || size + JSON.stringify(recBuf[n]).length < MAX_CHUNK)) { size += JSON.stringify(recBuf[n]).length; n++ }
    const chunk = recBuf.splice(0, n)
    const seq = recSeq++
    // (a keep-alive request over 64 KB is refused by browsers, and the first picture of the page is bigger than that)
    if (!BASE) return
    void fetch(`${BASE}/t/replay`, { method: 'POST', body: JSON.stringify({ sid, seq, events: chunk }), headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: size < 60_000, credentials: 'omit' })
      .then((r) => { if (r.status === 403 || r.status === 413) { recBlocked = true; stopRec() } }).catch(() => undefined)
  }
}

async function startRec() {
  if (stopRecording || recBlocked || !running) return
  try {
    const { record } = await import('rrweb')
    if (!running || level !== 'full' || stopRecording) return
    stopRecording = record({
      // the first picture of the page (type 2) is what the player needs most: send it at once, not at the next 5-second tick
      emit: (e) => { recBuf.push(e); if (e.type === 2) window.setTimeout(() => sendRecording(), 400) },
      maskAllInputs: true, // nothing typed is ever recorded
      blockClass: 'rr-block', maskTextClass: 'rr-mask',
      inlineStylesheet: true, slimDOMOptions: 'all',
      sampling: { mousemove: 120, scroll: 200, media: 800, input: 'last' },
      recordCanvas: false, collectFonts: false,
    }) ?? null
  } catch { recBlocked = true }
}

function stopRec() {
  stopRecording?.(); stopRecording = null
  if (recBlocked) recBuf = []
}

function applyLevel() {
  const next = levelFor(path, kind)
  if (next !== level) { level = next }
  if (level === 'full') void startRec()
  else { stopRec(); recBuf = [] } // detail is not allowed here: stop, and drop anything not sent yet
}

// ---------------------------------------------------------------------------------------------- public
/** Called when the page (route) changes. */
export function trackPage(p: string) {
  const clean = p.split('?')[0]
  if (!running || clean === path) return
  path = clean
  push({ type: 'pageview', path })
  applyLevel()
}

/** Called when sign-in state changes: a real vendor's account is never recorded in detail. */
export function setAccountKind(k: Kind) {
  if (k === kind) return
  kind = k
  if (running) { flush(); applyLevel() }
}

/** Something worth counting on its own: guest, signup, login, logout, language. */
export function trackEvent(type: 'guest' | 'signup' | 'login' | 'logout' | 'language' | 'custom', label?: string) {
  gaEvent(type === 'guest' ? 'try_demo' : type, label)
  push({ type, label })
}

function onClick(e: MouseEvent) {
  if (level !== 'full') return
  const el = (e.target as Element | null)?.closest?.('button, a, [role=button], [role=tab], [role=switch], [role=menuitem], summary')
  if (!el || el.closest('[data-no-track]')) return
  const label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (label) push({ type: 'click', label })
}
const onSubmit = (e: Event) => { if (level === 'full') push({ type: 'submit', label: (e.target as HTMLFormElement | null)?.getAttribute?.('aria-label') ?? 'form' }) } // never the values
const onError = (e: ErrorEvent) => { if (errorsSent++ < 5) push({ type: 'error', data: { message: String(e.message || 'error').slice(0, 160) } }) }
const onVisibility = () => { push({ type: 'visibility', label: document.hidden ? 'hidden' : 'visible' }); if (document.hidden) { flush(true); sendRecording(true) } }
const onHide = () => { flush(true); sendRecording(true) }

let timers: number[] = []

export function start() {
  if (import.meta.env.VITE_ANALYTICS_ENABLED !== "true") return
  if (running || !BASE || typeof window === 'undefined') return
  if (inFrame() || doNotTrack() || isTrackingOff()) return
  if (window.location.pathname.startsWith('/mouadh')) return
  sid = crypto.randomUUID()
  const vid = safe(() => { let v = localStorage.getItem(VID_KEY); if (!v) { v = crypto.randomUUID(); localStorage.setItem(VID_KEY, v) } return v }, crypto.randomUUID())
  path = window.location.pathname
  const q = new URLSearchParams(window.location.search)
  running = true; queue = []; recBuf = []; recSeq = 0; recBlocked = false; errorsSent = 0
  level = levelFor(path, kind)
  post('/t/start', {
    sid, vid, path, referrer: document.referrer, level, language: document.documentElement.lang || navigator.language,
    utm_source: q.get('utm_source') ?? q.get('ref') ?? '', utm_medium: q.get('utm_medium') ?? '', utm_campaign: q.get('utm_campaign') ?? '',
    screen_w: window.screen?.width, screen_h: window.screen?.height, viewport_w: window.innerWidth, tz: safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone, ''),
  })
  document.addEventListener('click', onClick, true)
  document.addEventListener('submit', onSubmit, true)
  window.addEventListener('error', onError)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onHide)
  timers = [
    window.setInterval(() => flush(), 4000),
    window.setInterval(() => { if (!document.hidden) post('/t/ping', { sid }) }, 15000),
    window.setInterval(() => sendRecording(), 5000),
  ]
  applyLevel()
}

export function stop() {
  if (!running) return
  flush(true); sendRecording(true)
  running = false; stopRec(); recBuf = []
  timers.forEach((t) => window.clearInterval(t)); timers = []
  document.removeEventListener('click', onClick, true)
  document.removeEventListener('submit', onSubmit, true)
  window.removeEventListener('error', onError)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onHide)
}

async function restart() { stop(); start() }
