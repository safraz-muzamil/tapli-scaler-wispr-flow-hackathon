import type { Context } from 'hono'

/** Parse a JSON object body; empty/invalid body becomes {}. */
export async function jsonBody(c: Context): Promise<Record<string, any>> {
  try {
    const b = await c.req.json()
    return b && typeof b === 'object' && !Array.isArray(b) ? b : {}
  } catch { return {} }
}
export const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
export const intOr = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : d }
