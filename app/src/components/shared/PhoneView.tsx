import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { BatteryFull, Signal, Smartphone, Wifi, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { PHONE_FRAME_NAME } from '@/lib/api'
import logoWhite from '@/assets/tapli-F-horizontal-white.svg'

// iPhone 17 Pro Max: 440 x 956 CSS pixels.
const SCREEN_W = 440
const SCREEN_H = 956
const BEZEL = 12
const STATUS_H = 54

// The logo plays for this long (milliseconds), then the app is shown.
const LAUNCHING = 2400

type Stage = 'launching' | 'app'

const insideFrame = () => { try { return window.self !== window.top } catch { return true } }
/** A phone or tablet (touch screen, or a mobile browser). They already get the phone layout, so the preview frame is only for computers. */
const isTouchDevice = () => {
  if (typeof window === 'undefined') return false
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  return coarse || /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent)
}
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Scale the phone down so it always fits the window height, never up. */
function useFitScale(active: boolean) {
  const [scale, setScale] = React.useState(1)
  React.useEffect(() => {
    if (!active) return
    const fit = () => setScale(Math.min(1, (window.innerHeight - 150) / (SCREEN_H + BEZEL * 2), (window.innerWidth - 32) / (SCREEN_W + BEZEL * 2)))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [active])
  return scale
}

/** Opens the app in an iPhone 17 Pro Max frame: the logo plays like a phone app opening, then it lands on Home in the guest demo. */
export function PhoneViewButton({ className }: { className?: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = React.useState(false)
  const [stage, setStage] = React.useState<Stage>('launching')
  const scale = useFitScale(open)

  // each time the phone opens, the logo plays first (no waiting if the person prefers less motion)
  React.useEffect(() => { if (open) setStage(prefersReducedMotion() ? 'app' : 'launching') }, [open])
  React.useEffect(() => {
    if (!open || stage !== 'launching' || prefersReducedMotion()) return
    const id = setTimeout(() => setStage('app'), LAUNCHING)
    return () => clearTimeout(id)
  }, [open, stage])

  if (insideFrame() || isTouchDevice()) return null // no phone inside the phone, and none on a real phone

  const w = (SCREEN_W + BEZEL * 2) * scale
  const h = (SCREEN_H + BEZEL * 2) * scale

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button variant="secondary" className={cn('hidden md:inline-flex', className)}>
          <Smartphone className="h-5 w-5" aria-hidden="true" /> {t('phone.open')}
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-navy-900/80 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-4 focus:outline-none">
          <div className="flex w-full max-w-md items-center justify-between gap-3 text-white">
            <div className="min-w-0">
              <DialogPrimitive.Title className="font-brand text-lg font-semibold">{t('phone.title')}</DialogPrimitive.Title>
              <p className="text-base text-white/80">{t('phone.size', { w: SCREEN_W, h: SCREEN_H })}</p>
            </div>
            <DialogPrimitive.Close asChild>
              <Button variant="secondary" size="sm"><X className="h-5 w-5" aria-hidden="true" /> {t('common.close')}</Button>
            </DialogPrimitive.Close>
          </div>

          <div style={{ width: w, height: h }} className="shrink-0">
            <div
              style={{ width: SCREEN_W + BEZEL * 2, height: SCREEN_H + BEZEL * 2, transform: `scale(${scale})`, transformOrigin: 'top left', padding: BEZEL }}
              className="relative rounded-[68px] bg-gradient-to-b from-[#3a3a3f] to-[#18181b] shadow-[0_40px_90px_-20px_rgba(0,0,0,0.7),inset_0_0_0_2px_rgba(255,255,255,0.12)]"
            >
              {/* side buttons */}
              <span aria-hidden="true" className="absolute -left-[3px] top-[150px] h-10 w-[3px] rounded-l bg-[#2a2a2e]" />
              <span aria-hidden="true" className="absolute -left-[3px] top-[220px] h-16 w-[3px] rounded-l bg-[#2a2a2e]" />
              <span aria-hidden="true" className="absolute -left-[3px] top-[300px] h-16 w-[3px] rounded-l bg-[#2a2a2e]" />
              <span aria-hidden="true" className="absolute -right-[3px] top-[260px] h-24 w-[3px] rounded-r bg-[#2a2a2e]" />

              <div className="relative h-full w-full overflow-hidden rounded-[56px] bg-white">
                {/* the app: loads behind the logo so it is ready when the logo goes */}
                <div className="absolute inset-0 bg-white">
                  <iframe title={t('phone.frameTitle')} name={PHONE_FRAME_NAME} src="/home" style={{ top: STATUS_H }} className="absolute inset-x-0 bottom-0 h-[calc(100%-54px)] w-full border-0" />
                </div>

                {/* the logo opens from the middle of the screen, like a phone app launching */}
                {stage === 'launching' && (
                  <div aria-hidden="true" style={{ transformOrigin: '50% 50%' }} className="phone-anim absolute inset-0 z-20 flex animate-[phone-launch_.45s_cubic-bezier(.2,.8,.2,1)] flex-col items-center justify-center overflow-hidden bg-blue-600">
                    <div className="relative flex items-center justify-center">
                      <span className="phone-anim absolute h-40 w-40 rounded-full bg-white/20 animate-[phone-ring_1.4s_ease-out_.45s_both]" />
                      <span className="phone-anim absolute h-40 w-40 rounded-full bg-amber-400/30 animate-[phone-ring_1.4s_ease-out_.75s_both]" />
                      <img src={logoWhite} alt="" className="phone-anim relative h-16 animate-[phone-pop_.7s_cubic-bezier(.2,1.2,.3,1)_.45s_both]" />
                    </div>
                    <span className="mt-10 h-1 w-32 overflow-hidden rounded-full bg-white/25">
                      <span className="phone-anim block h-full origin-left rounded-full bg-white animate-[phone-bar_1.5s_ease-in-out_.6s_both]" />
                    </span>
                  </div>
                )}

                {/* status bar, dynamic island and home bar sit on top of everything, like the real phone */}
                <div aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 top-0 z-30 flex items-end justify-between px-9 pb-1.5 text-[15px] font-semibold', stage === 'launching' ? 'text-white' : 'text-navy-900')} style={{ height: STATUS_H }}>
                  <span>9:41</span>
                  <span className="flex items-center gap-1.5"><Signal className="h-4 w-4" /><Wifi className="h-4 w-4" /><BatteryFull className="h-5 w-5" /></span>
                </div>
                <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[11px] z-40 h-[34px] w-[122px] -translate-x-1/2 rounded-full bg-black" />
                <button
                  type="button"
                  aria-label={t('phone.homeBar')}
                  onClick={() => setStage('launching')}
                  disabled={stage === 'launching'}
                  className="absolute bottom-0 left-1/2 z-40 flex h-6 w-44 -translate-x-1/2 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <span aria-hidden="true" className={cn('h-[5px] w-[140px] rounded-full', stage === 'launching' ? 'bg-white/80' : 'bg-navy-900/70')} />
                </button>
              </div>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
