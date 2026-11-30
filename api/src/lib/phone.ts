/** Any input -> stored 91XXXXXXXXXX, or null if it isn't a valid 10-digit Indian mobile. */
export function normalizePhone(input: string | null | undefined): string | null {
  let d = String(input ?? '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length !== 10) return null
  return '91' + d
}
export const displayPhone = (p: string) => (p.length === 12 && p.startsWith('91') ? p.slice(2) : p)
