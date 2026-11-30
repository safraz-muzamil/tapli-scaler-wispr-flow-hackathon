import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { api } from '@/lib/api'
import { errorText } from '@/lib/apiError'
import { orderUrl, openTabAfter, openWhatsApp, openWhatsAppAfter, quoteUrl, waTemplates } from '@/lib/waLink'
import { useLeadMutations } from './useLeads'
import { useOrderMutations } from './useOrders'
import { useUI } from './useUI'
import type { Lead, Order, Quote } from '@/types'

/** Customer actions shared by the card and the details panel, so both behave the same. */
export function useLeadActions() {
  const { t } = useTranslation()
  const ui = useUI()
  const m = useLeadMutations()
  const quoteFor = (lead: Lead) => api.get<Quote>(`/quotes/${lead.quote_id}`)

  return {
    /** Make Order */
    convert: async (lead: Lead) => {
      try {
        const order = await m.convert.mutateAsync(lead.id)
        toast.success(t('leads.orderMade', { number: order.order_number }))
        ui.closePanels()
        ui.openOrder(order.order_id ?? order.id)
      } catch (e) { toast.error(errorText(e)) }
    },
    /** Send Price: WhatsApp message with the price page link. No price yet? Open the panel to add one. */
    sendPrice: async (lead: Lead) => {
      if (!lead.quote_id) { toast(t('leads.priceFirst')); ui.openLead(lead.id); return }
      try {
        await openWhatsAppAfter(lead.phone, async () => {
          const q = await quoteFor(lead)
          return waTemplates.sendPrice({ name: lead.name, service: lead.service, amount: q.total_amount, link: quoteUrl(q.token) })
        })
      } catch (e) { toast.error(errorText(e)) }
    },
    viewPrice: (lead: Lead) => openTabAfter(async () => quoteUrl((await quoteFor(lead)).token)).catch((e) => toast.error(errorText(e))),
    setStatus: async (lead: Lead, status: Lead['status']) => {
      try { await m.update.mutateAsync({ id: lead.id, status }); toast.success(t('leads.statusSaved')) }
      catch (e) { toast.error(errorText(e)) }
    },
    /** Not Interested */
    notInterested: async (lead: Lead) => {
      try { await m.update.mutateAsync({ id: lead.id, status: 'lost' }); toast(t('leads.markedLost', { name: lead.name })) }
      catch (e) { toast.error(errorText(e)) }
    },
    remove: (lead: Lead, after?: () => void) =>
      ui.confirm({
        title: t('leads.deleteTitle', { name: lead.name }),
        description: t('leads.deleteText'),
        confirmLabel: t('common.delete'),
        onConfirm: async () => {
          try { await m.remove.mutateAsync(lead.id); toast.success(t('leads.deleted')); after?.() } catch (e) { toast.error(errorText(e)) }
        },
      }),
    pending: m.convert.isPending,
  }
}

/** Order actions: Mark Paid, Send Reminder, Done, Cancel. */
export function useOrderActions() {
  const { t } = useTranslation()
  const ui = useUI()
  const m = useOrderMutations()

  return {
    markPaid: (o: Order) => ui.openPayment(o.id),
    /** Send Reminder: "{name} ji, ₹{due} baaki hai. Pay karein: {link}" */
    sendReminder: (o: Order) => openWhatsApp(o.client_phone, waTemplates.paymentReminder({ name: o.client_name, due: o.due, link: orderUrl(o.token) })),
    /** Creates a pay link, then sends the same reminder message with that link. */
    sendPayLink: (o: Order) =>
      openWhatsAppAfter(o.client_phone, async () => {
        const link = await m.createPaymentLink.mutateAsync({ id: o.id })
        toast.success(t('orders.linkMade'))
        return waTemplates.paymentReminder({ name: o.client_name, due: link.amount, link: link.short_url })
      }).catch((e) => toast.error(errorText(e))),
    /** "{name} ji, aapka {service} ho gaya. Dhanyavaad!" */
    sendDoneMessage: (o: Order) => openWhatsApp(o.client_phone, waTemplates.orderDone({ name: o.client_name, service: o.service })),
    openBill: (o: Order) => window.open(orderUrl(o.token), '_blank', 'noopener'),
    markDone: async (o: Order) => {
      try { await m.update.mutateAsync({ id: o.id, status: 'completed' }); toast.success(t('orders.markedDone', { number: o.order_number })) }
      catch (e) { toast.error(errorText(e)) }
    },
    setStatus: async (o: Order, status: Order['status']) => {
      try { await m.update.mutateAsync({ id: o.id, status }); toast.success(t('common.saved')) }
      catch (e) { toast.error(errorText(e)) }
    },
    cancel: (o: Order) =>
      ui.confirm({
        title: t('orders.cancelTitle', { number: o.order_number }),
        description: t('orders.cancelText', { name: o.client_name }),
        confirmLabel: t('orders.cancelOrder'),
        onConfirm: async () => {
          try { await m.update.mutateAsync({ id: o.id, status: 'cancelled' }); toast(t('orders.cancelled', { number: o.order_number })) } catch (e) { toast.error(errorText(e)) }
        },
      }),
  }
}
