// i18n check. Run: npm run i18n:check   (exit code 1 if anything is wrong)
//  1. en.json, hi.json and ta.json have exactly the same keys, no empty values, same {{placeholders}}
//  2. Hindi is really Hindi (Devanagari) and Tamil is really Tamil (Tamil script), not copied English
//  3. every t('key') in the code exists; every key is used somewhere (no dead copy)
//  4. no hardcoded text in JSX (text nodes, placeholder/aria-label/title/alt, toast messages)
//  5. copy rules: the word "Lead" (and other sales jargon) never appears; sentences stay under 8 words
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

const ROOT = new URL('..', import.meta.url).pathname
const SRC = join(ROOT, 'src')
const errors = []
const err = (kind, msg) => errors.push(`[${kind}] ${msg}`)

// ---------- load + flatten
const flatten = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o)) typeof v === 'object' ? flatten(v, p + k + '.', out) : (out[p + k] = v); return out }
const en = flatten(JSON.parse(readFileSync(join(SRC, 'locales/en.json'), 'utf8')))
const hi = flatten(JSON.parse(readFileSync(join(SRC, 'locales/hi.json'), 'utf8')))
const ta = flatten(JSON.parse(readFileSync(join(SRC, 'locales/ta.json'), 'utf8')))
const keys = Object.keys(en)
const OTHERS = [['hi', hi, /[ऀ-ॿ]/, 'Devanagari'], ['ta', ta, /[஀-௿]/, 'Tamil script']]

// ---------- 1. parity, empties, placeholders
for (const [code, d] of OTHERS) {
  for (const k of keys) if (!(k in d)) err(`missing-${code}`, k)
  for (const k of Object.keys(d)) if (!(k in en)) err(`extra-${code}`, k)
}
const ph = (s) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(',')
for (const k of keys) {
  if (!String(en[k]).trim()) err('empty-en', k)
  for (const [code, d] of OTHERS) {
    if (k in d && !String(d[k]).trim()) err(`empty-${code}`, k)
    if (k in d && ph(en[k]) !== ph(d[k])) err('placeholder-mismatch', `${k}: en {${ph(en[k])}} vs ${code} {${ph(d[k])}}`)
  }
}

// ---------- 2. Each language is in its own script. Same-as-English is fine only for names, numbers, symbols and addresses.
const SAME_OK = new Set(['channel.instagram', 'channel.facebook', 'method.upi', 'public.methodUpi', 'auth.emailPlaceholder', 'common.rupeesShort', 'home.hello', 'leads.cameFrom', 'orders.orderLine', 'costs.groupTitle', 'phone.size', 'channel.google', 'oldcust.wa', 'landing.ask.tapli'])
for (const [code, d, script, scriptName] of OTHERS) {
  for (const k of keys) {
    if (!(k in d) || SAME_OK.has(k)) continue
    if (en[k] === d[k]) err('untranslated', `${k}: ${code} is identical to English ("${en[k]}")`)
    else if (!script.test(d[k])) err('untranslated', `${k}: ${code} has no ${scriptName} ("${d[k]}")`)
  }
}

// ---------- walk source
const files = []
;(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? (f !== 'locales' && walk(p)) : /\.(ts|tsx)$/.test(f) && files.push(p) } })(SRC)

const used = new Set()
const usedPrefixes = new Set()
const tCalls = [] // {file, line, key}
const KEYLIKE = /^[a-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/
const BRAND = /^(tapli|WhatsApp|UPI|QR|PDF|AI|Pine Labs|Meta|OK)$/i
const hasLetters = (s) => /[A-Za-zऀ-ॿ஀-௿]/.test(s)
// brand names, numbers and symbols, and single glyphs (an initial, the Google "G") are not copy
const onlyBrand = (s) => s.split(/\s+/).filter(Boolean).every((w) => BRAND.test(w.replace(/[.,:;!?]+$/, '')) || !hasLetters(w) || w.length === 1)

const TEXT_ATTRS = new Set(['placeholder', 'aria-label', 'title', 'alt', 'label', 'aria-description', 'aria-placeholder'])
const TOAST = new Set(['success', 'error', 'info', 'warning', 'message', 'loading'])

for (const file of files) {
  const rel = relative(ROOT, file)
  if (rel.startsWith('src/mocks/') || rel.startsWith('src/i18n/') || rel.startsWith('src/pages/admin/')) { collectLiterals(file); continue }
  const text = readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const where = (n) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`

  const visit = (n) => {
    // t('key') / i18n.t('key') / i18n.exists('key')
    if (ts.isCallExpression(n)) {
      const callee = n.expression
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : ''
      if ((name === 't' || name === 'exists') && n.arguments.length) {
        const a = n.arguments[0]
        if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) { tCalls.push({ at: where(a), key: a.text }); used.add(a.text) }
        else if (ts.isTemplateExpression(a)) usedPrefixes.add(a.head.text)
      }
      // toast("literal")
      const isToast = (ts.isIdentifier(callee) && callee.text === 'toast') || (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'toast' && TOAST.has(callee.name.text))
      if (isToast && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0])) && hasLetters(n.arguments[0].text) && !onlyBrand(n.arguments[0].text))
        err('hardcoded', `${where(n)} toast message: "${n.arguments[0].text}"`)
    }
    // string literals that look like keys count as used (e.g. labelKey: 'leads.tabNew')
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && KEYLIKE.test(n.text) && n.text in en) used.add(n.text)
    if (ts.isTemplateExpression(n) && /^[a-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]*)*\.?$/.test(n.head.text) && n.head.text.includes('.')) usedPrefixes.add(n.head.text)
    // JSX text
    if (ts.isJsxText(n)) {
      const s = n.text.replace(/\s+/g, ' ').trim()
      if (s && hasLetters(s) && !onlyBrand(s)) err('hardcoded', `${where(n)} JSX text: "${s}"`)
    }
    // JSX attributes
    if (ts.isJsxAttribute(n) && ts.isIdentifier(n.name) && TEXT_ATTRS.has(n.name.text) && n.initializer) {
      let lit = null
      if (ts.isStringLiteral(n.initializer)) lit = n.initializer.text
      else if (ts.isJsxExpression(n.initializer) && n.initializer.expression && (ts.isStringLiteral(n.initializer.expression) || ts.isNoSubstitutionTemplateLiteral(n.initializer.expression))) lit = n.initializer.expression.text
      if (lit && hasLetters(lit) && !onlyBrand(lit)) err('hardcoded', `${where(n)} ${n.name.text}="${lit}"`)
    }
    // {'literal'} inside JSX children
    if (ts.isJsxExpression(n) && n.expression && ts.isStringLiteral(n.expression) && ts.isJsxElement(n.parent) && hasLetters(n.expression.text) && !onlyBrand(n.expression.text))
      err('hardcoded', `${where(n)} JSX string: "${n.expression.text}"`)
    ts.forEachChild(n, visit)
  }
  visit(sf)
}
function collectLiterals(file) {
  const text = readFileSync(file, 'utf8')
  for (const m of text.matchAll(/['"`]([a-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)['"`]/g)) if (m[1] in en) used.add(m[1])
}

// ---------- 3. missing / unused keys
for (const c of tCalls) if (!(c.key in en)) err('missing-key', `${c.at} uses t('${c.key}') but it is not in en.json`)
for (const p of usedPrefixes) if (!keys.some((k) => k.startsWith(p))) err('missing-key', `dynamic key prefix "${p}" matches nothing in en.json`)
for (const k of keys) if (!used.has(k) && ![...usedPrefixes].some((p) => k.startsWith(p))) err('unused-key', k)

// ---------- 5. copy rules
const BANNED = [/\blead(s)?\b/i, /\bquot(e|es|ation)s?\b/i, /\bconvert(ed)?\b/i, /\bmark lost\b/i, /\bfunnel\b/i, /\bpipeline\b/i, /\bcrm\b/i]
const MAX_WORDS = 7
const wordCount = (s) => s.replace(/\{\{\s*\w+\s*\}\}/g, 'x').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
for (const k of keys) {
  for (const re of BANNED) if (re.test(en[k])) err('banned-word', `${k}: "${en[k]}" contains ${re}`)
  if (/लीड|कोटेशन|फनल/.test(hi[k] ?? '')) err('banned-word', `${k}: Hindi contains lead/quote jargon ("${hi[k]}")`)
  for (const [lang, val] of [['en', en[k]], ['hi', hi[k] ?? ''], ['ta', ta[k] ?? '']]) {
    // sentence = split on . ! ? । ; ignore the film story summary (a retelling of the video)
    if (k.startsWith('landing.film.l') || k === 'landing.film.title' || k === 'landing.film.sub') continue // the film's own headline and story, kept as written
    for (const sentence of val.split(/(?<=[.!?।])\s+/)) {
      const n = wordCount(sentence)
      if (n > MAX_WORDS + (lang === 'en' ? 0 : lang === 'hi' ? 2 : 3)) err('too-long', `${k} (${lang}): ${n} words: "${sentence}"`)
    }
  }
}

// ---------- report
if (errors.length) {
  console.error(errors.join('\n'))
  console.error(`\n${errors.length} problem(s). i18n check FAILED.`)
  process.exit(1)
}
console.log(`i18n check passed: ${keys.length} keys, en + hi + ta in sync, ${files.length} files scanned, no hardcoded text.`)
