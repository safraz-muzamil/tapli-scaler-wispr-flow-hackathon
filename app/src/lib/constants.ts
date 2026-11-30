import i18n from '@/i18n'
import type { Order, OrderStatus, PaymentMethod } from '@/types'

/** Customer tabs. Several internal statuses share one simple tab. */
export type LeadTab = 'new' | 'price' | 'lost' | 'all'
export const LEAD_TABS: { key: LeadTab; labelKey: string; statuses: string[] | null }[] = [
  { key: 'all', labelKey: 'leads.tabAll', statuses: null },
  { key: 'new', labelKey: 'leads.tabNew', statuses: ['new', 'follow_up', 'draft'] },
  { key: 'price', labelKey: 'leads.tabPrice', statuses: ['quoted', 'ready'] },
  { key: 'lost', labelKey: 'leads.tabLost', statuses: ['lost'] },
]

export type OrderTab = 'due' | 'paid' | 'done' | 'all'
/** What the person sees for an order. Money first: Paid / Due / Done (plus Cancelled). */
export type OrderKind = 'paid' | 'due' | 'done' | 'cancelled'
export function orderKind(o: Pick<Order, 'status'>): OrderKind {
  if (o.status === 'cancelled') return 'cancelled'
  if (o.status === 'completed') return 'done'
  if (o.status === 'paid') return 'paid'
  return 'due' // new, advance_pending, partly_paid
}
export const ORDER_TABS: { key: OrderTab; labelKey: string; kinds: OrderKind[] | null }[] = [
  { key: 'all', labelKey: 'orders.tabAll', kinds: null },
  { key: 'due', labelKey: 'orders.tabDue', kinds: ['due'] },
  { key: 'paid', labelKey: 'orders.tabPaid', kinds: ['paid'] },
  { key: 'done', labelKey: 'orders.tabDone', kinds: ['done'] },
]

export const LEAD_STATUS_OPTIONS = ['new', 'follow_up', 'quoted', 'ready', 'lost', 'draft'] as const
export const ORDER_STATUS_OPTIONS: OrderStatus[] = ['new', 'advance_pending', 'partly_paid', 'paid', 'completed', 'cancelled']

export const MANUAL_METHODS: Exclude<PaymentMethod, 'pine_labs'>[] = ['cash', 'upi', 'card', 'bank_transfer']
export const methodKey = (m: PaymentMethod) => `method.${m}`

export const CHANNELS = ['instagram', 'facebook', 'whatsapp', 'google', 'website', 'qr'] as const
export const CHANNEL_COLOR: Record<string, string> = {
  instagram: '#C13584', facebook: '#1877F2', whatsapp: '#128C4A', google: '#3367D6', website: '#0B1B4D', qr: '#2547E8',
}

/** "ai_call" -> "Missed call", "ad:instagram" -> "From Instagram" */
export function sourceLabel(source: string): string {
  const t = i18n.t.bind(i18n)
  if (source === 'ai_call' || source === 'booknow' || source === 'manual') return t(`source.${source}`)
  if (source.startsWith('ad:')) {
    const ch = source.slice(3)
    const known = (CHANNELS as readonly string[]).includes(ch)
    return t('source.from', { name: known ? t(`channel.${ch}`) : ch.charAt(0).toUpperCase() + ch.slice(1) })
  }
  return source
}
