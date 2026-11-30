// Where a visitor is, worked out from their network address ON THIS SERVER, from a database bundled with the app.
// The visitor is never asked for permission, no outside service is called, and the address itself is never stored.
// It is approximate: usually the right city for home internet, often only the right state for mobile data.
import geoip from 'fast-geoip'

export interface Place { country: string | null; region: string | null; city: string | null; lat: number | null; lon: number | null }

const PRIVATE = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80)/i
const round2 = (n: number) => Math.round(n * 100) / 100

export async function lookupPlace(ip: string): Promise<Place | null> {
  if (!ip || PRIVATE.test(ip)) return null
  const v4 = ip.replace(/^::ffff:/i, '')
  // The bundled database only knows IPv4. Asked about an IPv6 address it answers with a wrong place (Australia), so it is not asked.
  if (v4.includes(':')) return null
  try {
    const r = await Promise.race([geoip.lookup(v4), new Promise<null>((res) => setTimeout(() => res(null), 400))])
    if (!r) return null
    const ok = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null)
    return { country: ok(r.country), region: ok(r.region), city: ok(r.city), lat: Array.isArray(r.ll) && typeof r.ll[0] === 'number' ? round2(r.ll[0]) : null, lon: Array.isArray(r.ll) && typeof r.ll[1] === 'number' ? round2(r.ll[1]) : null }
  } catch { return null }
}
