import { cn, initials } from '@/lib/utils'

/** Initials in a soft square, or the person's own picture when one is set. */
export function Avatar({ name, size = 40, className, src, alt = '' }: { name: string; size?: number; className?: string; src?: string | null; alt?: string }) {
  if (src) return <img src={src} alt={alt} style={{ width: size, height: size }} className={cn('shrink-0 rounded-lg object-cover', className)} />
  return (
    <div
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }}
      className={cn('flex shrink-0 items-center justify-center rounded-lg bg-primary-soft font-brand font-semibold text-blue-700', className)}
    >
      {initials(name)}
    </div>
  )
}
