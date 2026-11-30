// Payment-link provider seam. Stage 1 ships the stub; stage 2 adds the Pine Labs implementation
// behind PINE_LABS_ENABLED without touching the routes.
import { config } from '../config'
import { newToken } from '../lib/token'
import { pineProvider } from './pine-labs'

export interface PaymentLinkRequest {
  orderId: string; orderNumber: number; amount: number; description?: string
  customer: { name: string; phone: string }
}
export interface PaymentLink { link_id: string; link_url: string; short_url: string; expires_at: Date }

export interface PaymentLinkProvider {
  readonly name: 'stub' | 'pine_labs'
  create(req: PaymentLinkRequest): Promise<PaymentLink>
  cancel(linkId: string): Promise<void>
}

const EXPIRY_HOURS = 48

export const stubProvider: PaymentLinkProvider = {
  name: 'stub',
  async create() {
    const id = `plink_${newToken('', 10)}`
    const url = `${config.appUrl}/pay/stub/${id}`
    return { link_id: id, link_url: url, short_url: url, expires_at: new Date(Date.now() + EXPIRY_HOURS * 3_600_000) }
  },
  async cancel() { /* nothing to cancel */ },
}

/** Real Pine Labs when PINE_LABS_ENABLED=true (credentials checked at boot), otherwise the stub. */
export function getPaymentProvider(): PaymentLinkProvider {
  return config.pine.enabled ? pineProvider : stubProvider
}

/** Stub link ids start with plink_; real Pine ids start with pl-v1-. The poller only asks Pine about real ones. */
export const isStubLinkId = (id: string | null | undefined) => !id || id.startsWith('plink_')
