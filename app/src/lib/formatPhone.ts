/** 91XXXXXXXXXX -> 10 digits for display */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return ''
  const d = phone.replace(/\D/g, '')
  return d.length === 12 && d.startsWith('91') ? d.slice(2) : d.slice(-10)
}

/** Pretty "98450 12345" */
export function formatPhonePretty(phone: string | null | undefined): string {
  const d = formatPhone(phone)
  if (/^10000000\d{2}$/.test(d)) return '••••• •' + d.slice(-4)
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : d
}

/** Any user input -> stored 91XXXXXXXXXX. Returns null if not a valid 10-digit Indian mobile. */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length !== 10) return null
  return '91' + d
}

export const isValidPhone10 = (input: string) => normalizePhone(input) !== null
