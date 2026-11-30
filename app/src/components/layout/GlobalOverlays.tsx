import { useTranslation } from 'react-i18next'
import { SlideOver } from './SlideOver'
import { LeadDetail } from '@/components/leads/LeadDetail'
import { OrderDetail } from '@/components/orders/OrderDetail'
import { ClientDetail } from '@/components/clients/ClientDetail'
import { NewLeadModal } from '@/components/leads/NewLeadModal'
import { FollowUpDialog } from '@/components/leads/FollowUpDialog'
import { PaymentModal } from '@/components/orders/PaymentModal'
import { ExpenseModal } from '@/components/expenses/ExpenseModal'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { useUI } from '@/hooks/useUI'

/** Single mount point for every slide-over and dialog, so any card or page can open them through useUI(). */
export function GlobalOverlays() {
  const ui = useUI()
  const { t } = useTranslation()
  const top = ui.panels.at(-1)
  return (
    <>
      <SlideOver
        open={!!top}
        onClose={ui.closePanels}
        onBack={ui.panels.length > 1 ? ui.backPanel : undefined}
        title={top ? t(`panel.${top.type}`) : ''}
        wide={top?.type === 'client'}
      >
        {top?.type === 'lead' && <LeadDetail key={top.id} id={top.id} />}
        {top?.type === 'order' && <OrderDetail key={top.id} id={top.id} />}
        {top?.type === 'client' && <ClientDetail key={top.id} id={top.id} />}
      </SlideOver>

      <NewLeadModal open={ui.newLeadOpen || !!ui.editLead} lead={ui.editLead} onClose={() => { ui.closeNewLead(); ui.closeEditLead() }} />
      <FollowUpDialog lead={ui.followUpLead} onClose={ui.closeFollowUp} />
      <PaymentModal open={!!ui.payment} orderId={ui.payment?.orderId} onClose={ui.closePayment} />
      <ExpenseModal open={!!ui.expense} orderId={ui.expense?.orderId} onClose={ui.closeExpense} />
      <ConfirmDialog options={ui.confirmOptions} onClose={ui.closeConfirm} />

    </>
  )
}
