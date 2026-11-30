import { randomBytes } from 'node:crypto'

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** URL-safe random token, ~58 bits+ of entropy at the default length. */
export function newToken(prefix = '', len = 12): string {
  const bytes = randomBytes(len)
  let s = ''
  for (let i = 0; i < len; i++) s += ALPHABET[bytes[i] % ALPHABET.length]
  return prefix + s
}
