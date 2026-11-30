// WhatsApp via prefilled wa.me links (no Business API). The vendor taps the link and sends from their own WhatsApp.
import { formatINRNumber } from '../lib/money'
import { config } from '../config'

/** wa.me needs the 91 country prefix. Accepts 10-digit, 0-prefixed or 91XXXXXXXXXX. */
export function waLink(phone: string, message: string): string {
  const clean = phone.replace(/\D/g, '').replace(/^91/, '')
  return `https://wa.me/91${clean}?text=${encodeURIComponent(message)}`
}

export const quoteUrl = (token: string) => `${config.appUrl}/q/${token}`
export const orderUrl = (token: string) => `${config.appUrl}/o/${token}`
export const bookNowUrl = (slug: string, utm?: string) => `${config.appUrl}/b/${slug}${utm ? `?utm_source=${utm}` : ''}`

/**
 * Customer messages: short Hinglish, under 10 words each. They are content, not interface copy, so they do not change
 * with the vendor's app language. Keep identical to app/src/lib/waLink.ts (tests/whatsapp.test.ts compares them).
 */
export const templates = {
  sendPrice: (p: { name: string; service: string | null; amount: number; link: string }) =>
    `Namaste ${p.name} ji. Aapka kaam: ${p.service ?? '—'}. Price: ₹${formatINRNumber(p.amount)}. Dekhein: ${p.link}`,
  paymentReminder: (p: { name: string; due: number; link: string }) =>
    `${p.name} ji, ₹${formatINRNumber(p.due)} baaki hai. Pay karein: ${p.link}`,
  orderDone: (p: { name: string; service: string | null }) =>
    `${p.name} ji, aapka ${p.service ?? 'kaam'} ho gaya. Dhanyavaad!`,
}

export const LEAD_TEMPLATES = ['send_price'] as const
export const ORDER_TEMPLATES = ['payment_reminder', 'order_done'] as const
export type LeadTemplate = (typeof LEAD_TEMPLATES)[number]
export type OrderTemplate = (typeof ORDER_TEMPLATES)[number]

export interface WhatsAppMessage { template: string; phone: string; message: string; url: string }

export const toMessage = (template: string, phone: string, message: string): WhatsAppMessage => ({ template, phone, message, url: waLink(phone, message) })
