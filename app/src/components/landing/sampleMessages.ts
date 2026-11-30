import { waTemplates } from '@/lib/waLink'

/**
 * Example customer messages shown on the landing page. They call the real templates, so the page always shows exactly
 * what customers get. They stay in Hinglish in every app language because customers receive them that way.
 * The names and amounts are made up.
 */
export const SAMPLE_MESSAGES = {
  price: waTemplates.sendPrice({ name: 'Anita', service: 'AC Service', amount: 185000, link: 'tapli.app/q/…' }),
  reminder: waTemplates.paymentReminder({ name: 'Anita', due: 135000, link: 'tapli.app/o/…' }),
  done: waTemplates.orderDone({ name: 'Anita', service: 'AC Service' }),
}

/** Made-up customer shown in the phone illustration. */
export const SAMPLE_CUSTOMER = { name: 'Anita', initial: 'A' }
