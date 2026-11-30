import { formatINRNumber } from './formatMoney'

/** wa.me needs the 91 country prefix. Accepts 10-digit or 91XXXXXXXXXX. */
export function waLink(phone: string, message: string): string {
  const clean = phone.replace(/\D/g, '').replace(/^91/, '')
  return `https://wa.me/91${clean}?text=${encodeURIComponent(message)}`
}

/**
 * Messages that go to CUSTOMERS. They stay in short Hinglish whatever language the vendor's app is in, so they are
 * content, not interface copy. Keep identical to api/src/services/whatsapp.ts (the API test compares them).
 */
export const waTemplates = {
  sendPrice: (p: { name: string; service: string | null; amount: number; link: string }) =>
    `Namaste ${p.name} ji. Aapka kaam: ${p.service ?? '—'}. Price: ₹${formatINRNumber(p.amount)}. Dekhein: ${p.link}`,
  paymentReminder: (p: { name: string; due: number; link: string }) =>
    `${p.name} ji, ₹${formatINRNumber(p.due)} baaki hai. Pay karein: ${p.link}`,
  orderDone: (p: { name: string; service: string | null }) =>
    `${p.name} ji, aapka ${p.service ?? 'kaam'} ho gaya. Dhanyavaad!`,
}

// Customer-facing intro for the share sheet (Hinglish, like the other customer messages)
export const shareIntro = (business: string) => `${business} ko yahan book karein:`

export const quoteUrl = (token: string) => `${window.location.origin}/q/${token}`
export const orderUrl = (token: string) => `${window.location.origin}/o/${token}`
export const bookNowUrl = (slug: string, utm?: string) => `${window.location.origin}/b/${slug}${utm ? `?utm_source=${utm}` : ''}`

export function openWhatsApp(phone: string, message: string) {
  window.open(waLink(phone, message), '_blank', 'noopener,noreferrer')
}

/** Open WhatsApp after an async step (e.g. creating a link) without tripping popup blockers. */
export async function openWhatsAppAfter(phone: string, build: () => Promise<string>) {
  const w = window.open('about:blank', '_blank')
  try {
    const url = waLink(phone, await build())
    if (w) w.location.href = url
    else window.location.href = url
  } catch (e) {
    w?.close()
    throw e
  }
}

export function openTabAfter(build: () => Promise<string>) {
  const w = window.open('about:blank', '_blank')
  return build().then(
    (url) => { if (w) w.location.href = url },
    (e) => { w?.close(); throw e },
  )
}

/** wa.me link with no recipient: WhatsApp lets the vendor pick a chat or status to share to. */
export const waShareLink = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`
