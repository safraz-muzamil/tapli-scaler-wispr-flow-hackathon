// Pine Labs Plural (UAT/prod) payment links, verified against pinelabs.com/docs/online-payments (Oct 2026):
//   POST  /pay/v1/paymentlink                      create   (amount {value,currency}, merchant_payment_link_reference = idempotency key)
//   GET   /pay/v1/paymentlink/{id}                 status   CREATED|CLICKED|PAYMENT_INITIATED|PROCESSED|PARTIAL_PROCESSED|EXPIRED|CANCELLED
//   PATCH /pay/v1/paymentlink/{id}/resend          resend the SMS/email
//   PUT   /pay/v1/paymentlink/{id}/cancel          only CREATED or CLICKED links can be cancelled
//   POST  /auth/v1/token                           client_credentials -> bearer token
// The official @plural_pinelabs/agent-toolkit (Vercel AI SDK adapter) only exposes order tools (createOrder, getOrder,
// cancelOrder, createRefund), not payment links — so the four PRD tools are implemented here as plain REST calls under the
// PRD's names. No LLM sits in the money path.
import { randomUUID } from 'node:crypto'
import { config } from '../config'
import { ApiError } from '../lib/errors'
import { displayPhone } from '../lib/phone'
import type { PaymentLink, PaymentLinkProvider, PaymentLinkRequest } from './payment-links'

export type PineLinkStatus = 'CREATED' | 'CLICKED' | 'PAYMENT_INITIATED' | 'PROCESSED' | 'PARTIAL_PROCESSED' | 'EXPIRED' | 'CANCELLED'
export interface PineLink { payment_link_id: string; payment_link: string; status: PineLinkStatus; expire_by?: string; amount?: { value: number }; amount_due?: { value: number } }

/** How a Pine status maps onto our payment row. */
export function mapPineStatus(s: string): 'paid' | 'failed' | 'pending' {
  if (s === 'PROCESSED') return 'paid'
  if (s === 'EXPIRED' || s === 'CANCELLED') return 'failed'
  return 'pending' // CREATED, CLICKED, PAYMENT_INITIATED, PARTIAL_PROCESSED (our links are single full-amount payments)
}

export class PineLabsClient {
  private token: { value: string; expiresAt: number } | null = null
  constructor(private cfg = config.pine) {}

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - 60_000 > Date.now()) return this.token.value
    const res = await fetch(`${this.cfg.baseUrl}/auth/v1/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Request-ID': randomUUID(), 'Request-Timestamp': new Date().toISOString() },
      body: JSON.stringify({ client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret, grant_type: 'client_credentials' }),
    })
    const body: any = await res.json().catch(() => ({}))
    if (!res.ok || !body.access_token) {
      console.error('Pine Labs auth failed', res.status, body?.message ?? '')
      throw new ApiError(502, 'Could not authenticate with the payment provider', 'payment_provider_auth')
    }
    const expiresAt = body.expires_at ? Date.parse(body.expires_at) : Date.now() + Number(body.expires_in ?? 3000) * 1000
    this.token = { value: body.access_token, expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 3_000_000 }
    return this.token.value
  }

  private async call<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const res = await fetch(`${this.cfg.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`, 'Content-Type': 'application/json',
        'Request-ID': randomUUID(), 'Request-Timestamp': new Date().toISOString(),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (res.status === 401 && !retried) { this.token = null; return this.call<T>(method, path, body, true) }
    const text = await res.text()
    const json: any = text ? (() => { try { return JSON.parse(text) } catch { return {} } })() : {}
    if (!res.ok) {
      console.error(`Pine Labs ${method} ${path} -> ${res.status}`, JSON.stringify(json).slice(0, 400))
      throw new ApiError(502, json?.message || 'The payment provider rejected the request', 'payment_provider_error')
    }
    return json as T
  }

  // --- the four PRD tools ----------------------------------------------------------------------------------------
  create_payment_link(a: { amount: number; reference: string; orderId: string; description?: string; customer: { name: string; phone: string }; expireBy: Date }) {
    const [first, ...rest] = a.customer.name.trim().split(/\s+/)
    return this.call<PineLink>('POST', '/pay/v1/paymentlink', {
      amount: { value: a.amount, currency: 'INR' },
      merchant_payment_link_reference: a.reference.slice(0, 50), // idempotency key: a repeat returns the existing link
      description: a.description,
      expire_by: a.expireBy.toISOString(),
      allowed_payment_methods: ['UPI', 'CARD'],
      customer: { first_name: first, ...(rest.length ? { last_name: rest.join(' ') } : {}), mobile_number: displayPhone(a.customer.phone), country_code: '91' },
      merchant_metadata: { order_id: a.orderId },
    })
  }
  get_payment_link_by_id(id: string) { return this.call<PineLink>('GET', `/pay/v1/paymentlink/${encodeURIComponent(id)}`) }
  resend_payment_link_notification(id: string) { return this.call<unknown>('PATCH', `/pay/v1/paymentlink/${encodeURIComponent(id)}/resend`) }
  cancel_payment_link(id: string) { return this.call<unknown>('PUT', `/pay/v1/paymentlink/${encodeURIComponent(id)}/cancel`) }
}

let shared: PineLabsClient | null = null
export const pineClient = () => (shared ??= new PineLabsClient())
export const resetPineClient = () => { shared = null }

const EXPIRY_HOURS = 48
export const pineProvider: PaymentLinkProvider = {
  name: 'pine_labs',
  async create(req: PaymentLinkRequest): Promise<PaymentLink> {
    const expireBy = new Date(Date.now() + EXPIRY_HOURS * 3_600_000)
    const link = await pineClient().create_payment_link({
      amount: req.amount, orderId: req.orderId, description: req.description ?? `Order #${req.orderNumber}`, customer: req.customer, expireBy,
      reference: `${req.orderNumber}-${randomUUID().slice(0, 12)}`, // unique per link (the order UUID travels in merchant_metadata)
    })
    return { link_id: link.payment_link_id, link_url: link.payment_link, short_url: link.payment_link, expires_at: link.expire_by ? new Date(link.expire_by) : expireBy }
  },
  async cancel(linkId: string) {
    // Pine only cancels CREATED/CLICKED links; one that is already paid/expired/cancelled must not block cancelling our order.
    const l = await pineClient().get_payment_link_by_id(linkId)
    if (l.status === 'CREATED' || l.status === 'CLICKED') await pineClient().cancel_payment_link(linkId)
  },
}
