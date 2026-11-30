// Ask Tapli: finds the order or customer the owner asked for by voice.
// The speech model gives the name as it heard it (any script) and the same name in English letters.
// We compare both against name, service and phone, ignoring titles like "madam" or "amma",
// and tolerating the usual spelling differences (Anita / Aneetha, Priya / Priyaa).
// Pure functions, no imports, so they can be tested on their own.

export interface Candidate { id: string; name: string; service?: string | null; phone?: string | null; extra?: string | null }
export type MatchStatus = 'one' | 'many' | 'none'
export interface MatchResult { status: MatchStatus; matches: Candidate[] }

const HONORIFICS = new Set([
  'madam', 'mam', 'maam', "ma'am", 'sir', 'ji', 'amma', 'anna', 'akka', 'bhaiya', 'bhai', 'didi', 'sahab', 'saab', 'sahib', 'mr', 'mrs', 'ms', 'aunty', 'uncle', 'thambi', 'anni', 'ayya',
  'मैडम', 'मैम', 'सर', 'जी', 'भैया', 'भाई', 'दीदी', 'साहब', 'आंटी', 'अंकल',
  'மேடம்', 'சார்', 'அம்மா', 'அண்ணா', 'அக்கா', 'தம்பி', 'அண்ணி', 'ஐயா',
])

const strip = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC')

/** Lowercase, no punctuation, no titles. Returns the words that are left. */
export function words(input: string | null | undefined): string[] {
  return strip(String(input ?? '').toLowerCase())
    .replace(/[.,;:!?"'’()\-_/\\]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !HONORIFICS.has(w))
}

/** A spelling-tolerant key for English letters: aa->a, ee->i, th->t, ph->f, doubled letters once, and so on. */
export function phoneticKey(word: string): string {
  if (!/^[a-z0-9]+$/.test(word)) return word // other scripts and numbers are compared as they are
  let w = word
  const rules: [RegExp, string][] = [
    [/ck/g, 'k'], [/q/g, 'k'], [/ph/g, 'f'], [/(t|d|k|g|c|b|s)h/g, '$1'], [/w/g, 'v'], [/z/g, 'j'], [/x/g, 'ks'],
    [/ee|ii|ea/g, 'i'], [/oo|uu/g, 'u'], [/aa/g, 'a'], [/ai|ay|ey/g, 'e'], [/y/g, 'i'],
  ]
  for (const [re, to] of rules) w = w.replace(re, to)
  return w.replace(/(.)\1+/g, '$1')
}

function tokenMatches(qt: string, ct: string): boolean {
  if (qt === ct) return true
  if (/^\d+$/.test(qt)) return ct.includes(qt) && qt.length >= 3
  if (qt.length >= 3 && ct.startsWith(qt)) return true
  const a = phoneticKey(qt), b = phoneticKey(ct)
  return a === b || (a.length >= 3 && b.startsWith(a))
}

/** Every word of the query must match some word of the text. */
function matchesText(queryWords: string[], text: string): boolean {
  if (!queryWords.length) return false
  const tw = words(text)
  return queryWords.every((qt) => tw.some((ct) => tokenMatches(qt, ct)))
}

export function matchItems(cands: Candidate[], query: string, queryLatin = ''): MatchResult {
  const variants = [words(query), words(queryLatin)].filter((v) => v.length)
  if (!variants.length) return { status: 'none', matches: [] }
  const digits = (s: string | null | undefined) => String(s ?? '').replace(/\D/g, '')
  const byName = cands.filter((c) => variants.some((v) => matchesText(v, c.name)))
  let hits = byName
  if (!hits.length) hits = cands.filter((c) => variants.some((v) => matchesText(v, c.service ?? '') || matchesText(v, digits(c.phone)) || matchesText(v, c.extra ?? '')))
  // the same person can appear twice (two orders): keep one entry per exact name only when there is a single name
  if (hits.length === 1) return { status: 'one', matches: hits }
  if (!hits.length) return { status: 'none', matches: [] }
  // an exact full-name match beats a partial one ("Anita Sharma" over "Anita Sharma Rao")
  const exact = hits.filter((c) => variants.some((v) => v.join(' ') === words(c.name).join(' ')))
  if (exact.length === 1) return { status: 'one', matches: exact }
  return { status: 'many', matches: hits }
}

const SCREENS: { route: string; words: string[] }[] = [
  { route: '/home', words: ['home', 'main', 'होम', 'मुख्य', 'முகப்பு', 'ஹோம்'] },
  { route: '/orders', words: ['order', 'orders', 'ऑर्डर', 'ஆர்டர்', 'ஆர்டர்கள்'] },
  { route: '/leads', words: ['new', 'newcustomers', 'नए', 'नया', 'புதிய'] },
  { route: '/clients', words: ['old', 'repeat', 'पुराने', 'पुराना', 'பழைய'] },
  { route: '/profits', words: ['profit', 'profits', 'मुनाफा', 'मुनाफ़ा', 'லாபம்'] },
  { route: '/call-assistant', words: ['receptionist', 'reception', 'रिसेप्शनिस्ट', 'रिसेप्शन', 'வரவேற்பாளர்'] },
  { route: '/share', words: ['share', 'शेयर', 'பகிர்'] },
  { route: '/settings', words: ['setting', 'settings', 'सेटिंग', 'सेटिंग्स', 'அமைப்புகள்', 'செட்டிங்ஸ்'] },
]
/** "orders", "profit page", "பழைய வாடிக்கையாளர்கள்" -> a route, or null. */
export function resolveScreen(query: string, queryLatin = ''): string | null {
  const ws = [...words(query), ...words(queryLatin)]
  // "old customers" and "new customers" both contain "customers": the word before decides
  for (const s of SCREENS) if (ws.some((w) => s.words.includes(w))) return s.route
  return null
}
