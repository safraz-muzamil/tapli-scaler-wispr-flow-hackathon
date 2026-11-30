import { createHmac, timingSafeEqual } from 'node:crypto'

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/**
 * ElevenLabs post-call webhooks: header `ElevenLabs-Signature: t=<unix>,v0=<hex>` where
 * v0 = HMAC-SHA256(secret, `${t}.${rawBody}`). Rejects timestamps more than 30 minutes off.
 */
export function verifyElevenLabs(rawBody: string, header: string | undefined, secret: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header || !secret) return false
  const parts = Object.fromEntries(header.split(',').map((kv) => { const i = kv.indexOf('='); return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()] }))
  const t = Number(parts.t)
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > 30 * 60 || !parts.v0) return false
  return safeEqual(createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex'), parts.v0)
}

/**
 * Pine Labs webhooks (Standard-Webhooks style): headers webhook-id, webhook-timestamp, webhook-signature (`v1,<base64>`,
 * possibly several, space-separated). signed content = `${id}.${timestamp}.${rawBody}`, key = base64-decoded dashboard secret.
 * The handler re-fetches status from the API, so replays are harmless — the timestamp window is therefore wide (24h) to
 * allow Pine's delayed retries.
 */
export function verifyPineLabs(rawBody: string, h: { id?: string; timestamp?: string; signature?: string }, secret: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!h.id || !h.timestamp || !h.signature || !secret) return false
  const ts = Number(h.timestamp)
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 24 * 3600) return false
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', key).update(`${h.id}.${h.timestamp}.${rawBody}`).digest('base64')
  return h.signature.split(' ').some((s) => safeEqual(s.replace(/^v1,/, ''), expected))
}
