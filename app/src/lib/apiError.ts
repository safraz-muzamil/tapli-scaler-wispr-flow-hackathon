import i18n from '@/i18n'
import { ApiError } from '@/lib/api'

/** Plain, translated text for any error. Server messages are English, so we map the error `code` instead. */
export function errorText(e: unknown): string {
  const t = i18n.t.bind(i18n)
  if (e instanceof ApiError && e.code && i18n.exists(`errors.${e.code}`)) return t(`errors.${e.code}`)
  if (e instanceof TypeError) return t('errors.network') // fetch could not reach the server
  if (e instanceof ApiError && e.status >= 500) return t('errors.server')
  return t('errors.generic')
}
