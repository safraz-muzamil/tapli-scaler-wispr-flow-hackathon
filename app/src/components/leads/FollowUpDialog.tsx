import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { useLeadMutations } from '@/hooks/useLeads'
import { addDays, formatDateShort, toDateOnly, todayISO } from '@/lib/dates'
import { errorText } from '@/lib/apiError'
import { cn } from '@/lib/utils'
import type { Lead } from '@/types'

/** "Call Later": pick a day and the customer shows up on that day's list. */
export function FollowUpDialog({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { update } = useLeadMutations()
  const [date, setDate] = useState('')
  useEffect(() => { if (lead) setDate(lead.follow_up_date && lead.follow_up_date >= todayISO() ? lead.follow_up_date : toDateOnly(addDays(new Date(), 1))) }, [lead])

  const chips = [
    { label: t('common.tomorrow'), days: 1 },
    { label: t('leads.later.in3'), days: 3 },
    { label: t('leads.later.nextWeek'), days: 7 },
  ]
  return (
    <Dialog open={!!lead} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('leads.callLater')}</DialogTitle>
          <DialogDescription>{lead?.name} · {t('leads.later.help')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => {
            const v = toDateOnly(addDays(new Date(), c.days))
            return (
              <button key={c.days} type="button" onClick={() => setDate(v)} aria-pressed={date === v}
                className={cn('min-h-[48px] rounded-xl border-2 px-4 text-md font-medium transition-colors', date === v ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-ink-200 text-navy-800 hover:bg-surface')}>{c.label}</button>
            )
          })}
        </div>
        <Field label={t('leads.later.day')} required>
          <Input type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button disabled={!date || update.isPending}
            onClick={async () => {
              try {
                await update.mutateAsync({ id: lead!.id, status: 'follow_up', follow_up_date: date })
                toast.success(t('leads.later.set', { date: formatDateShort(date) }))
                onClose()
              } catch (e) { toast.error(errorText(e)) }
            }}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
