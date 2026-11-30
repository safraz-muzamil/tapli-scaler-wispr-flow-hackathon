import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { VoiceInput, VoiceTextarea } from '@/components/ui/voice'
import { useAuth } from '@/hooks/useAuth'
import { useLeadMutations } from '@/hooks/useLeads'
import { formatPhone, normalizePhone } from '@/lib/formatPhone'
import { todayISO } from '@/lib/dates'
import { serviceIcon } from '@/lib/serviceIcon'
import { errorText } from '@/lib/apiError'
import { cn } from '@/lib/utils'
import type { Lead } from '@/types'

type Errors = Partial<Record<'name' | 'phone' | 'service', string>>

/** Add flow: Name, Phone, pick the work (pictures with words), Save. Editing shows date and notes too. */
export function NewLeadModal({ open, lead, onClose }: { open: boolean; lead?: Lead | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { vendor } = useAuth()
  const { create, update } = useLeadMutations()
  const editing = !!lead
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [service, setService] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Errors>({})

  useEffect(() => {
    if (!open) return
    setName(lead?.name ?? ''); setPhone(lead ? formatPhone(lead.phone) : ''); setService(lead?.service ?? '')
    setEventDate(lead?.event_date ?? ''); setNotes(lead?.notes ?? ''); setErrors({})
  }, [open, lead])

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const e: Errors = {}
    if (name.trim().length < 2) e.name = t('validation.name')
    if (!normalizePhone(phone)) e.phone = t('validation.phone')
    if (!service) e.service = t('validation.work')
    setErrors(e)
    if (Object.keys(e).length) return
    try {
      if (editing) {
        await update.mutateAsync({ id: lead!.id, name, phone, service, event_date: eventDate || null, notes: notes || null })
        toast.success(t('common.saved'))
      } else {
        await create.mutateAsync({ name, phone, service })
        toast.success(t('leads.added'))
      }
      onClose()
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  const busy = create.isPending || update.isPending
  const services = vendor?.services ?? []

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing ? t('leads.editTitle') : t('leads.addTitle')}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-5" noValidate>
          <Field label={t('leads.nameLabel')} required error={errors.name}>
            <VoiceInput value={name} onValueChange={setName} placeholder={t('leads.namePlaceholder')} autoComplete="off" autoFocus aria-invalid={!!errors.name} />
          </Field>
          <Field label={t('leads.phoneLabel')} required error={errors.phone}>
            <div className="flex">
              <span className="flex items-center rounded-l-sm border border-r-0 border-ink-200 bg-surface-2 px-3 text-md text-navy-800">+91</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 11))} inputMode="tel" placeholder="98450 12345" className="rounded-l-none" aria-invalid={!!errors.phone} />
            </div>
          </Field>
          <fieldset>
            <legend className="mb-2 text-base font-medium text-navy-800">{t('leads.workLabel')} <span aria-hidden="true" className="text-error">*</span></legend>
            {services.length === 0 ? (
              <p className="rounded-sm bg-surface px-4 py-3 text-md text-muted">{t('leads.noServices')}</p>
            ) : (
              <div role="radiogroup" aria-label={t('leads.workLabel')} className="grid max-h-[300px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {services.map((s) => {
                  const Icon = serviceIcon(s.name)
                  const on = service === s.name
                  return (
                    <button
                      key={s.name} type="button" role="radio" aria-checked={on} onClick={() => setService(s.name)}
                      className={cn('relative flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-sm border-2 px-2 py-3 text-center text-base font-medium leading-tight transition-all duration-150',
                        on ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-ink-200 bg-white text-navy-900 hover:border-blue-300')}
                    >
                      {on && <Check className="absolute right-1.5 top-1.5 h-5 w-5 text-blue-600" aria-hidden="true" />}
                      <Icon className="h-7 w-7" aria-hidden="true" />
                      {s.name}
                    </button>
                  )
                })}
              </div>
            )}
            {errors.service && <p role="alert" className="mt-1.5 text-sm font-medium text-error">{errors.service}</p>}
          </fieldset>
          {editing && (
            <>
              <Field label={t('leads.dateLabel')}><Input type="date" min={todayISO()} value={eventDate} onChange={(e) => setEventDate(e.target.value)} /></Field>
              <Field label={t('leads.notesLabel')}><VoiceTextarea value={notes} onValueChange={setNotes} maxLength={500} /></Field>
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={busy}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
