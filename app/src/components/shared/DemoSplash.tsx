import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { demoSplash, useDemoSplash } from '@/lib/demoSplash'
import { cn } from '@/lib/utils'
import whiteLogo from '@/assets/tapli-F-horizontal-white.svg'

/**
 * Full-screen blue opening, the same as the one inside the Phone view: the logo pops in over two soft rings (white, then amber)
 * with a loading line underneath. Sits above everything, so the page change underneath is never seen.
 * The animations carry on from where index.html's first screen already is, so there is no restart when React takes over.
 */
export function DemoSplash() {
  const { t } = useTranslation()
  const phase = useDemoSplash()
  const start = useRef<number | null>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const shown = useRef(0)
  // draw the line every frame, easing toward the real progress and never going backwards
  useEffect(() => {
    if (phase === 'idle') { shown.current = 0; return }
    if (shown.current === 0) shown.current = demoSplash.startAt()
    let raf = 0
    const frame = () => {
      const target = phase === 'leave' ? 1 : demoSplash.progress()
      shown.current = Math.max(shown.current, shown.current + (target - shown.current) * 0.18)
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, shown.current).toFixed(4)})`
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [phase])
  if (phase === 'idle') { start.current = null; return null }
  if (start.current === null) start.current = -Math.round(demoSplash.elapsed())
  const d = start.current
  const leaving = phase === 'leave'
  return (
    <div role="status" aria-live="polite" className={cn('fixed inset-0 z-[100] flex flex-col items-center justify-center bg-blue-600 transition-opacity duration-300', leaving ? 'opacity-0' : 'opacity-100')}>
      <div aria-hidden="true" className="relative flex items-center justify-center motion-reduce:[&_*]:!animate-none">
        <span className="absolute h-40 w-40 rounded-full bg-white/20" style={{ animation: `phone-ring 1.4s ease-out ${d + 100}ms infinite both` }} />
        <span className="absolute h-40 w-40 rounded-full bg-amber-400/30" style={{ animation: `phone-ring 1.4s ease-out ${d + 400}ms infinite both` }} />
        <img src={whiteLogo} alt="" className="relative h-14 sm:h-16" style={{ animation: `phone-pop .7s cubic-bezier(.2,1.2,.3,1) ${d}ms both` }} />
      </div>
      <span aria-hidden="true" className="mt-10 h-1 w-32 overflow-hidden rounded-full bg-white/25">
        <span ref={bar} className="block h-full w-full origin-left rounded-full bg-white" style={{ transform: `scaleX(${demoSplash.startAt()})` }} />
      </span>
      <span className="sr-only">{t('auth.guestOpening')}</span>
    </div>
  )
}
