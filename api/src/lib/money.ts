/** All money is integer paise. */
export const discountAmount = (subtotal: number, type: string | null | undefined, value: number | null | undefined) =>
  !type || !value ? 0 : type === 'flat' ? Math.min(value, subtotal) : Math.round((subtotal * value) / 10_000) // percent = basis points

/** ₹ with Indian digit grouping; paise only when not a whole rupee (same output as the frontend's formatMoney). */
export function formatINR(paise: number): string {
  const hasPaise = Math.round(paise) % 100 !== 0
  return (paise < 0 ? '-₹' : '₹') + Math.abs(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: hasPaise ? 2 : 0, maximumFractionDigits: 2 })
}

/** Indian-grouped number with no ₹ sign, for message templates that print their own ₹. 185000 -> "1,850" */
export function formatINRNumber(paise: number): string {
  const hasPaise = Math.round(paise) % 100 !== 0
  return Math.abs(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: hasPaise ? 2 : 0, maximumFractionDigits: 2 })
}
