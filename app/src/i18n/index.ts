// react-i18next setup. English, Hindi and Tamil ship now. Only English is in the first download; Hindi and Tamil are
// fetched the moment someone needs them (their phone is set to it, or they pick it), so the first screen is lighter. Telugu and Malayalam are listed in the picker as
// "Coming soon" on purpose: they need a native speaker to review the wording before they go live.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '@/locales/en.json'
import { trackEvent } from '@/lib/analytics'

export type LangCode = 'en' | 'hi' | 'ta' | 'te' | 'ml'
export interface LangOption { code: LangCode; native: string; ready: boolean }

/** Each language is named in its own script. `ready: false` means "Coming soon". */
export const LANGUAGES: LangOption[] = [
  { code: 'en', native: 'English', ready: true },
  { code: 'hi', native: 'हिन्दी', ready: true },
  { code: 'ta', native: 'தமிழ்', ready: true },
  { code: 'te', native: 'తెలుగు', ready: false },
  { code: 'ml', native: 'മലയാളം', ready: false },
]
const READY = LANGUAGES.filter((l) => l.ready).map((l) => l.code as string)
const KEY = 'tapli.lang'

function stored(): string | null {
  try { return localStorage.getItem(KEY) } catch { return null }
}
/** True once the person has picked a language (the picker is shown until then). */
export const hasChosenLanguage = () => READY.includes(stored() ?? '')

/** Saved choice, else the browser's language (so a customer opening a WhatsApp link sees their language), else English. */
function initialLanguage(): LangCode {
  const s = stored()
  if (s && READY.includes(s)) return s as LangCode
  const nav = typeof navigator !== 'undefined' ? navigator.language?.toLowerCase() ?? '' : ''
  return nav.startsWith('hi') ? 'hi' : nav.startsWith('ta') ? 'ta' : 'en'
}

function applyDocumentLanguage(code: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = code
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en',
  fallbackLng: 'en',
  supportedLngs: ['en', 'hi', 'ta'],
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
})
applyDocumentLanguage(i18n.language)

const loaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = { hi: () => import('@/locales/hi.json'), ta: () => import('@/locales/ta.json') }
/** Fetch a language the first time it is needed, then switch to it. English is always there. */
async function useLanguage(code: string) {
  if (code !== 'en' && !i18n.hasResourceBundle(code, 'translation')) {
    try { i18n.addResourceBundle(code, 'translation', (await loaders[code]()).default) } catch { return } // offline: stay as is
  }
  await i18n.changeLanguage(code)
  applyDocumentLanguage(code)
}
// the saved choice, or the phone's own language, arrives a moment after the first paint (the opening screen covers it)
const first = initialLanguage()
if (first !== 'en') void useLanguage(first)

export function setLanguage(code: LangCode) {
  if (!READY.includes(code)) return
  try { localStorage.setItem(KEY, code) } catch { /* private mode: still switch for this visit */ }
  void useLanguage(code)
  trackEvent('language', code)
}

/** BCP-47 locale for dates and numbers. */
const LOCALES: Record<string, string> = { hi: 'hi-IN', ta: 'ta-IN' }
export const currentLocale = () => LOCALES[i18n.language] ?? 'en-IN'

export default i18n
