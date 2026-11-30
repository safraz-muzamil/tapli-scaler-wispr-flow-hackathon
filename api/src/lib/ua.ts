// Reads the browser, operating system and kind of device from a User-Agent string, and says where a visit came from.
// Plain pattern matching: no outside service, nothing sent anywhere.

export interface UaInfo { device: 'mobile' | 'tablet' | 'desktop' | 'bot'; os: string; osVersion: string | null; browser: string; browserVersion: string | null; isBot: boolean }

const major = (v: string | undefined) => (v ? v.split(/[._]/)[0] : null)

export function parseUserAgent(ua: string | undefined | null): UaInfo {
  const s = (ua ?? '').slice(0, 400)
  if (!s) return { device: 'desktop', os: 'Unknown', osVersion: null, browser: 'Unknown', browserVersion: null, isBot: false }
  const isBot = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp\/|curl|wget|python-requests|httpclient|monitor|pingdom|uptime/i.test(s)

  let os = 'Other', osVersion: string | null = null, m: RegExpMatchArray | null
  if ((m = s.match(/Windows NT (\d+\.\d+)/))) { os = 'Windows'; osVersion = ({ '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7' } as Record<string, string>)[m[1]] ?? m[1] }
  else if ((m = s.match(/(?:iPhone|iPad|iPod).*? OS (\d+[._]\d+)/))) { os = 'iOS'; osVersion = major(m[1]) }
  else if ((m = s.match(/Android (\d+(?:\.\d+)?)/))) { os = 'Android'; osVersion = major(m[1]) }
  else if ((m = s.match(/Mac OS X (\d+[._]\d+)/))) { os = 'macOS'; osVersion = m[1].replace('_', '.') }
  else if (/CrOS/.test(s)) os = 'ChromeOS'
  else if (/Linux|X11/.test(s)) os = 'Linux'
  else if (/Android/.test(s)) os = 'Android'

  // order matters: Edge, Opera and Samsung also say "Chrome"; Chrome also says "Safari"
  let browser = 'Other', browserVersion: string | null = null
  const tests: [string, RegExp][] = [
    ['Edge', /(?:Edg|EdgA|EdgiOS|Edge)\/(\d+)/], ['Opera', /(?:OPR|Opera)\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/],
  ]
  for (const [name, re] of tests) { const x = s.match(re); if (x) { browser = name; browserVersion = x[1]; break } }
  if (/FBAN|FBAV/.test(s)) { browser = 'Facebook app'; browserVersion = null }
  else if (/Instagram/.test(s)) { browser = 'Instagram app'; browserVersion = null }
  else if (/LinkedInApp/.test(s)) { browser = 'LinkedIn app'; browserVersion = null }
  else if (/; wv\)|WebView/.test(s) && os === 'Android') { browser = 'In-app browser'; browserVersion = null }

  let device: UaInfo['device'] = 'desktop'
  if (isBot) device = 'bot'
  else if (/iPad|Tablet|PlayBook|Silk/.test(s) || (/Android/.test(s) && !/Mobile/.test(s))) device = 'tablet'
  else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/.test(s)) device = 'mobile'
  return { device, os, osVersion, browser, browserVersion, isBot }
}

const SOURCES: [string, RegExp][] = [
  ['LinkedIn', /(^|\.)(linkedin\.com|lnkd\.in)$/], ['WhatsApp', /(^|\.)(whatsapp\.com|wa\.me)$/], ['Google', /(^|\.)google\.[a-z.]+$/],
  ['Instagram', /(^|\.)instagram\.com$/], ['Facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me)$/], ['X (Twitter)', /(^|\.)(twitter\.com|x\.com|t\.co)$/],
  ['YouTube', /(^|\.)(youtube\.com|youtu\.be)$/], ['Bing', /(^|\.)bing\.com$/], ['Telegram', /(^|\.)(t\.me|telegram\.org)$/], ['GitHub', /(^|\.)github\.com$/],
  ['Reddit', /(^|\.)reddit\.com$/], ['Medium', /(^|\.)medium\.com$/],
]

/** The host of a referrer URL, or null. */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, '') || null } catch { return null }
}

/** Where a visit came from, in plain words. A ?utm_source=... on the link wins, because you chose it. */
export function sourceOf(referrerHost: string | null, utmSource: string | null, ownHosts: string[] = []): string {
  const u = (utmSource ?? '').trim().toLowerCase()
  if (u) { const hit = SOURCES.find(([, re]) => re.test(`${u}.com`) || re.test(u)); return hit ? hit[0] : u.slice(0, 40) }
  if (!referrerHost) return 'Direct'
  if (ownHosts.includes(referrerHost)) return 'Direct'
  const hit = SOURCES.find(([, re]) => re.test(referrerHost))
  return hit ? hit[0] : referrerHost
}
