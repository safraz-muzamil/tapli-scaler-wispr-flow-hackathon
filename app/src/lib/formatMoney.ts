/** All money on the wire is integer paise. Display: ₹{(amount / 100).toLocaleString('en-IN')} */
export function formatMoney(paise: number | null | undefined, opts: { dash?: boolean } = {}): string {
  if (paise === null || paise === undefined) return opts.dash === false ? '₹0' : '—'
  const rupees = paise / 100
  const hasPaise = Math.round(paise) % 100 !== 0
  return (
    (rupees < 0 ? '-₹' : '₹') +
    Math.abs(rupees).toLocaleString('en-IN', {
      minimumFractionDigits: hasPaise ? 2 : 0,
      maximumFractionDigits: 2,
    })
  )
}

/** Compact form for tight spaces: ₹1.2L, ₹45K */
export function formatMoneyCompact(paise: number): string {
  const r = paise / 100
  if (Math.abs(r) >= 10_000_000) return `₹${(r / 10_000_000).toFixed(1)}Cr`
  if (Math.abs(r) >= 100_000) return `₹${(r / 100_000).toFixed(1)}L`
  if (Math.abs(r) >= 10_000) return `₹${(r / 1000).toFixed(0)}K`
  return formatMoney(paise)
}

export const toPaise = (rupees: number | string) => Math.round(Number(rupees || 0) * 100)
export const toRupees = (paise: number) => paise / 100

/** Indian-grouped number with no ₹ sign, for message templates that print their own ₹. 185000 -> "1,850" */
export function formatINRNumber(paise: number): string {
  const hasPaise = Math.round(paise) % 100 !== 0
  return Math.abs(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: hasPaise ? 2 : 0, maximumFractionDigits: 2 })
}
