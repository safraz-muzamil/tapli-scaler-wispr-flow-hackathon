import { useSyncExternalStore } from 'react'

/** The blue "tapli" opening screen shown for a moment while the demo shop opens. */
type Phase = 'idle' | 'show' | 'leave'
let phase: Phase = 'idle'
let startedAt = 0 // the first screen counts from the moment the page started, so the line carries on from the one in index.html
// The loading line tells the truth: it follows the real work, and it never sits still at 90%.
//  - The work is told about in steps: stage(from, to) means "now working on the part between from and to".
//    Inside a step the line keeps creeping forward (fast at first, then slower, but never frozen); finish() means all done.
//  - It also never runs faster than the minimum time, so a quick load still glides across instead of jumping to the end.
let low = 0, high = 0.45, since = 0, done = false, handover = 0
// Each time the screen is shown it gets a new number. A hide meant for an older showing (the first screen's timer, say)
// is ignored, so one showing can never close or reset another.
let epoch = 0
let minMs = 1500
const CREEP_MS = 3000
const listeners = new Set<() => void>()
const set = (p: Phase) => { phase = p; listeners.forEach((l) => l()) }

/** A fresh visit to the landing page opens with the tapli screen too (once per tab, never inside the Phone view or on customer links). */
const INTRO_KEY = 'tapli.intro'
const introEligible = () => { try { const p = window.location.pathname; return (p === '/' || p === '/welcome') && window.self === window.top && !sessionStorage.getItem(INTRO_KEY) } catch { return false } }
if (typeof window !== 'undefined' && introEligible()) {
  try { sessionStorage.setItem(INTRO_KEY, '1') } catch { /* private mode: it may play again on reload */ }
  phase = 'show'; epoch++
  const mine = epoch
  low = 0.3; high = 0.8; since = 0; handover = 0.3 // the first screen in index.html already drew the line up to about 30%
  // Stays for at least 1.5 seconds, and longer if the page is not really ready yet (fonts, pictures), so the landing page
  // is already complete when the screen fades and the page never seems to load in pieces. Never more than 6 seconds.
  const wait = (ms: number) => new Promise<void>((res) => window.setTimeout(res, ms))
  const loaded = new Promise<void>((res) => { if (document.readyState === 'complete') res(); else window.addEventListener('load', () => res(), { once: true }) })
  const fonts = (document.fonts?.ready ?? Promise.resolve()).then(() => undefined)
  void Promise.all([wait(Math.max(700, 1500 - performance.now())), Promise.race([Promise.all([loaded, fonts]), wait(Math.max(0, 6000 - performance.now()))])]).then(() => { if (epoch !== mine) return; demoSplash.finish(); window.setTimeout(() => demoSplash.hide(mine), 250) }) // let the line reach the end first
}

export const demoSplash = {
  /** Shows the screen from the start and returns its number. */
  show: (minimum = 1500) => { minMs = minimum; startedAt = performance.now(); low = 0; high = 0.45; since = startedAt; done = false; handover = 0; epoch++; set('show'); return epoch },
  /** Where the line starts when the screen first appears (the first visit carries on from the page's own line). */
  startAt: () => handover,
  /** The work moved on: the line now heads for somewhere between `from` and `to`. */
  stage: (from: number, to: number) => { low = from; high = to; since = performance.now() },
  /** All the work is done: the line may go to the end. */
  finish: () => { done = true },
  /** Where the line should be right now, 0 to 1. */
  progress: () => {
    const now = performance.now(), dt = now - since
    const work = done ? 1 : low + (high - low) * 0.95 * (dt / (dt + CREEP_MS))
    return Math.min(work, Math.min(1, (now - startedAt) / minMs))
  },
  /** How long the screen has been up, so the loading line can carry on from where it is. */
  elapsed: () => Math.max(0, performance.now() - startedAt),
  /** Fade out, then remove. */
  hide: (which?: number) => {
    if (phase === 'idle' || (which !== undefined && which !== epoch)) return
    const mine = epoch; set('leave')
    window.setTimeout(() => { if (phase === 'leave' && epoch === mine) set('idle') }, 350)
  },
}
export const useDemoSplash = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => phase, () => 'idle' as Phase)
