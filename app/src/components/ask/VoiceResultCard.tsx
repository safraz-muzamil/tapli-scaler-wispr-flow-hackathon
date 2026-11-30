import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useUI } from '@/hooks/useUI'
import { useVoiceFocus, voiceFocus, type VoiceFocus } from '@/lib/voiceFocus'

const HIDE_AFTER_MS = 8000

/** The glass card pinned at the top of a list when Ask Tapli opens something there: what was asked, the answer, one button, a close. */
export function VoiceResultCard({ kind }: { kind: VoiceFocus['kind'] }) {
  const { t } = useTranslation()
  const ui = useUI()
  const f = useVoiceFocus()
  const show = !!f && f.kind === kind

  useEffect(() => {
    if (!show) return
    const timer = window.setTimeout(() => voiceFocus.clear(), HIDE_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [show, f?.at])

  if (!show || !f) return null
  const open = () => { if (kind === 'order') ui.openOrder(f.id); else if (kind === 'new_customer') ui.openLead(f.id); else ui.openClient(f.id); voiceFocus.clear() }
  return (
    <section className="voice-glass mb-4 flex items-start gap-3 p-4" role="status" aria-label={t('askTapli.title')}>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-navy-700">{t('askTapli.asked', { what: f.asked || t(`askTapli.askedFallback.${kind === "order" ? "order" : "customer"}`, { name: f.name }) })}</p>
        <p className="mt-1 font-brand text-lg font-semibold text-navy-900">{f.answer || t('askTapli.here')}</p>
        <Button size="sm" className="mt-3" onClick={open}>{t('askTapli.openDetails')}</Button>
      </div>
      <button type="button" onClick={() => voiceFocus.clear()} aria-label={t('askTapli.close')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-navy-800 hover:bg-white/70">
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </section>
  )
}
