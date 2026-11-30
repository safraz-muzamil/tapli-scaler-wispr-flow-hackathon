// The live server may be asleep (free hosting stops a server after 15 quiet minutes, and waking it takes up to a minute).
// As soon as any page opens, and every few minutes while it stays open, tap the server on the shoulder so it is awake
// by the time someone presses "Continue as Guest". The answer is never read.
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.trim()

export function keepServerAwake() {
  if (!BASE || typeof window === 'undefined' || window.self !== window.top) return
  let url = ''
  try { url = new URL(BASE).origin + '/health' } catch { return }
  const ping = () => { if (!document.hidden) void fetch(url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(() => undefined) }
  ping()
  window.setInterval(ping, 4 * 60_000)
}
