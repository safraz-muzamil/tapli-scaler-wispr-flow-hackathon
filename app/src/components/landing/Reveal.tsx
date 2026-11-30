import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Fades/slides content in once when it scrolls into view. Skipped entirely for reduced-motion users. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) { setShown(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect() } }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      style={{ transitionDelay: shown ? `${delay}ms` : '0ms' }}
      className={cn('transition-all duration-700 ease-tap motion-reduce:transition-none', shown ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0', className)}
    >
      {children}
    </div>
  )
}

export function SectionHeading({ eyebrow, title, titleId, children, align = 'center', invert }: { eyebrow?: string; title: ReactNode; titleId?: string; children?: ReactNode; align?: 'center' | 'left'; invert?: boolean }) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
      {eyebrow && <p className={cn('mb-2 hidden text-sm font-semibold uppercase sm:mb-3 sm:block tracking-[0.12em]', invert ? 'text-blue-200' : 'text-blue-700')}>{eyebrow}</p>}
      <h2 id={titleId} className={cn('font-brand text-[clamp(1.75rem,2vw+1rem,2.4rem)] font-semibold leading-[1.15] tracking-tight text-balance', invert ? 'text-white' : 'text-navy-900')}>{title}</h2>
      {children && <p className={cn('mt-3 hidden text-md leading-relaxed sm:mt-4 sm:block sm:text-lg', invert ? 'text-blue-100' : 'text-muted')}>{children}</p>}
    </div>
  )
}
