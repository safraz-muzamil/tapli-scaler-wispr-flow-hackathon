// Google Analytics 4, switched on only when VITE_GA_ID (like G-ABC123XYZ) is set at build time. Without it, nothing is loaded.
// It follows the same rules as tapli's own visitor counting: not when the browser says "Do Not Track", not when the visitor
// pressed "Turn tracking off", not inside the Phone view, never on the owner portal, and never on a customer's private link
// (/b, /q, /o), because those addresses carry secrets. No advertising features, and the address is anonymised.
const ID = ((import.meta.env.VITE_ANALYTICS_ENABLED === "true" ? import.meta.env.VITE_GA_ID : undefined) as string | undefined)?.trim()
const OFF_KEY = 'tapli.noTrack'

type Gtag = (...args: unknown[]) => void
declare global { interface Window { dataLayer?: unknown[]; gtag?: Gtag } }

let ready = false
const safe = <T,>(fn: () => T, fallback: T): T => { try { return fn() } catch { return fallback } }
const blockedPath = (p: string) => /^\/(b|q|o)\//.test(p) || p.startsWith('/mouadh')
const allowed = () =>
  !!ID && /^G-[A-Z0-9]{4,}$/i.test(ID) && !safe(() => window.self !== window.top, true) && navigator.doNotTrack !== '1' &&
  !safe(() => localStorage.getItem(OFF_KEY) === '1', false) && !blockedPath(window.location.pathname)

export function startGoogleAnalytics() {
  if (ready || !allowed()) return
  ready = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() { (window.dataLayer as unknown[]).push(arguments) } as Gtag
  window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' })
  window.gtag('js', new Date())
  window.gtag('config', ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  const s = document.createElement('script')
  s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ID!)}`
  document.head.appendChild(s)
}

/** Call on every screen change. */
export function gaPage(path: string) {
  if (!ready || blockedPath(path)) return
  window.gtag?.('event', 'page_view', { page_path: path, page_location: window.location.origin + path, page_title: document.title })
}

/** A few named moments: guest, signup, login, language. Never any typed words. */
export function gaEvent(name: string, label?: string) {
  if (!ready) return
  window.gtag?.('event', name, label ? { label: label.slice(0, 40) } : {})
}

/** When the visitor turns tracking off, stop at once. */
export function stopGoogleAnalytics() {
  if (!ID) return
  ;(window as unknown as Record<string, unknown>)[`ga-disable-${ID}`] = true
  ready = false
}
