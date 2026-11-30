import { useEffect, useState, type ComponentProps } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'

const EVENT = 'tapli:signin-choice'

/**
 * A "Sign In / Sign Up" link on the landing page. A normal click asks first: "Want to try the demo first?"
 * (open the demo, or carry on to sign in). Ctrl/Cmd/middle click still opens the sign-in page directly.
 */
export function SignInLink({ onClick, ...props }: Omit<ComponentProps<typeof Link>, 'to'>) {
  const { prepareDemo } = useAuth()
  return (
    <Link
      to="/login"
      {...props}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        prepareDemo() // start getting the demo ready now, before they even answer
        window.dispatchEvent(new Event(EVENT))
      }}
    />
  )
}

/** The question itself. Mounted once on the landing page. */
export function SignInChoice() {
  const { t } = useTranslation()
  const { guest } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { const on = () => setOpen(true); window.addEventListener(EVENT, on); return () => window.removeEventListener(EVENT, on) }, [])
  const yes = async () => {
    setBusy(true)
    try { await guest(); nav('/') } catch { toast.error(t('errors.couldNotOpenDemo')); setBusy(false) }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('landing.choice.title')}</DialogTitle>
          <DialogDescription>{t('landing.choice.text')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 pt-2">
          <Button size="lg" onClick={yes} disabled={busy} autoFocus>
            {busy ? t('auth.guestOpening') : t('landing.choice.yes')} {!busy && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
          </Button>
          <Button size="lg" variant="secondary" disabled={busy} onClick={() => { setOpen(false); nav('/login') }}>{t('landing.choice.no')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
