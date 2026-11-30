import { cn } from '@/lib/utils'

/** Three small Brand Blue dots that pulse one after another. Still (no movement) when the person asked for reduced motion. */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('inline-flex items-center gap-1', className)}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 w-1.5 rounded-full bg-blue-600 motion-safe:animate-pulse" style={{ animationDelay: `${i * 180}ms`, animationDuration: '1s' }} />
      ))}
    </span>
  )
}
