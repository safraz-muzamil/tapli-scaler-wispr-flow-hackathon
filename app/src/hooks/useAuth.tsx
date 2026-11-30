import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, apiAs, ApiError, getToken, setToken } from '@/lib/api'
import { trackEvent } from '@/lib/analytics'
import { demoSplash } from '@/lib/demoSplash'
import type { Vendor } from '@/types'

interface AuthCtx {
  vendor: Vendor | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  signup: (b: { email: string; password: string; business_name: string; phone: string }) => Promise<void>
  /** Continue as Guest: opens the shared demo workspace with sample data */
  guest: () => Promise<void>
  /** Get the demo ready in the background (safe to call many times). Called when someone shows interest in it. */
  prepareDemo: () => void
  logout: () => void
  refresh: () => Promise<void>
}
const Ctx = createContext<AuthCtx | null>(null)

/** Set (for this tab only) once someone presses Continue as Guest, so a fresh visit still opens on the landing page. */
const ENTERED_KEY = 'tapli.enteredDemo'
export const hasEnteredDemo = () => { try { return sessionStorage.getItem(ENTERED_KEY) === '1' } catch { return false } }

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [vendor, setVendor] = useState<Vendor | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!getToken()) { setVendor(null); return }
    try {
      const { vendor } = await api.get<{ vendor: Vendor }>('/auth/me')
      setVendor(vendor)
    } catch { setToken(null); setVendor(null) }
  }, [])

  useEffect(() => {
    // Restore an existing session, but never create a guest session automatically.
    // Guest access must happen only when the visitor explicitly clicks the demo CTA.
    refresh().finally(() => setLoading(false))
  }, [refresh])

  const login = useCallback(async (email: string, password: string) => {
    const r = await api.post<{ token: string; vendor: Vendor }>('/auth/login', { email, password })
    setToken(r.token); localStorage.removeItem('tapli.signedOut'); setVendor(r.vendor); trackEvent('login')
  }, [])
  const signup = useCallback(async (b: { email: string; password: string; business_name: string; phone: string }) => {
    const r = await api.post<{ token: string; vendor: Vendor }>('/auth/signup', b)
    setToken(r.token); localStorage.removeItem('tapli.signedOut'); setVendor(r.vendor); trackEvent('signup')
  }, [])
  // The demo is made ready in the background as soon as someone shows interest (Sign In / Sign Up, or pointing at the guest button).
  // By the time they press "Yes", the answer is usually already here and Home's numbers are already loaded.
  interface Prep { got?: { token: string; vendor: Vendor }; k: number; warmed: boolean; promise: Promise<{ token: string; vendor: Vendor }> }
  const prep = useRef<Prep | null>(null)
  const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms))
  const showStage = (p: Prep) => { if (!p.got) demoSplash.stage(0, 0.45); else demoSplash.stage(0.5 + 0.12 * p.k, 0.5 + 0.12 * (p.k + 1)) }
  const prepareDemo = useCallback((): Prep => {
    if (prep.current) return prep.current
    const p: Prep = { k: 0, warmed: false, promise: null as never }
    p.promise = (async () => {
      // A sleeping server answers with an error or not at all for up to a minute. Keep trying quietly instead of giving up.
      let got: { token: string; vendor: Vendor } | undefined
      for (let tries = 0; !got; tries++) {
        try { got = await api.post<{ token: string; vendor: Vendor }>('/auth/guest') } catch (e) {
          const waking = !(e instanceof ApiError) || e.status >= 502 || e.status === 0
          if (!waking || tries >= 40) throw e
          await sleep(2000)
        }
      }
      p.got = got; showStage(p)
      const as = apiAs(got.token) // reads with the demo's token, without signing anyone in yet
      const bump = <T,>(q: Promise<T>) => q.finally(() => { p.k++; showStage(p) })
      const warm = [
        bump(qc.prefetchQuery({ queryKey: ['stats'], queryFn: () => as.get('/stats') })),
        bump(qc.prefetchQuery({ queryKey: ['tasks', 'today'], queryFn: () => as.get('/tasks/today') })),
        bump(qc.prefetchQuery({ queryKey: ['lead-machine'], queryFn: () => as.get('/lead-machine/stats') })),
        bump(qc.prefetchQuery({ queryKey: ['expenses', 'all'], queryFn: () => as.get('/expenses') })),
      ]
      await Promise.race([Promise.allSettled(warm), sleep(6000)]) // never hold the logo for more than 6 seconds on Home's numbers
      p.warmed = true
      return got
    })()
    p.promise.catch(() => { if (prep.current === p) prep.current = null }) // a failed try is forgotten, so the next press tries again
    prep.current = p
    return p
  }, [qc])

  // One opening at a time: a second tap while the demo is opening joins the first instead of starting a second one over it.
  const opening = useRef<Promise<void> | null>(null)
  const openDemo = useCallback(async () => {
    const ready = !!prep.current?.warmed
    const shownAs = demoSplash.show(ready ? 900 : 1500) // already prepared: a short, quick opening. Otherwise at least 1.5 seconds.
    const p = prepareDemo(); showStage(p)
    await new Promise<void>((res) => requestAnimationFrame(() => res()))
    let r: { token: string; vendor: Vendor }
    try {
      ;[r] = await Promise.all([Promise.race([p.promise, sleep(100_000).then(() => { throw new Error('The demo took too long to open') })]), sleep(ready ? 900 : 1500)])
    } catch (e) { setToken(null); prep.current = null; demoSplash.hide(shownAs); throw e }
    demoSplash.finish()
    try { sessionStorage.setItem(ENTERED_KEY, '1') } catch { /* private mode: the landing page may show once more */ }
    setToken(r.token); localStorage.removeItem('tapli.signedOut'); setVendor(r.vendor); trackEvent('guest')
    prep.current = null // the next opening gets a fresh one
    window.setTimeout(() => demoSplash.hide(shownAs), 350) // the line reaches the end, and the page underneath has switched to Home
  }, [prepareDemo])
  const guest = useCallback(() => {
    if (opening.current) return opening.current
    opening.current = openDemo().finally(() => { opening.current = null })
    return opening.current
  }, [openDemo])
  const logout = useCallback(() => {
    setToken(null); localStorage.setItem('tapli.signedOut', '1'); setVendor(null); qc.clear(); trackEvent('logout')
  }, [qc])

  return <Ctx.Provider value={{ vendor, loading, login, signup, guest, prepareDemo: () => { prepareDemo() }, logout, refresh }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth must be used inside <AuthProvider>')
  return c
}
