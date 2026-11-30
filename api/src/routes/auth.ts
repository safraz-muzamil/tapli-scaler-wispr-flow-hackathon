import { randomUUID } from 'node:crypto'
import { demoMode } from '../config'
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { vendors, type ServiceItem } from '../db/schema'
import { ApiError, bad } from '../lib/errors'
import { jsonBody, str } from '../lib/body'
import { normalizePhone } from '../lib/phone'
import { hashPassword, verifyPassword } from '../lib/password'
import { requireAuth, signToken, type AppEnv } from '../middleware/auth'
import { vendorView } from '../services/domain'
import { config } from '../config'
import { rateLimit } from '../middleware/rateLimit'
import { logSecurity } from '../lib/security-log'
import { clientIp } from './track'
import { DEMO_EMAIL, DEMO_PHOTO, populateSampleData, seedDemo } from '../db/seed'

const EMAIL = /^\S+@\S+\.\S+$/
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 40) || 'vendor'

export function authRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  /** Accounts listed in SAMPLE_DATA_EMAILS (default contact@demo.invalid) start with sample data; everyone else starts empty. */
  async function withSampleData(vendor: typeof vendors.$inferSelect) {
    if (!config.sampleDataEmails.includes(vendor.email.toLowerCase())) return vendor
    const { populated } = await populateSampleData(db, vendor)
    if (!populated) return vendor
    return (await db.select().from(vendors).where(eq(vendors.id, vendor.id)))[0]
  }

  /** Create the shared demo vendor once, even if several first-time guests arrive together. */
  let guestSeeding: Promise<unknown> | null = null
  async function ensureGuestVendor() {
    const find = async () => (await db.select().from(vendors).where(eq(vendors.email, DEMO_EMAIL)))[0]
    let v = await find()
    if (!v) {
      guestSeeding ??= seedDemo(db).catch(() => undefined).finally(() => { guestSeeding = null })
      await guestSeeding
      v = await find()
    }
    if (!v) throw new ApiError(500, 'Could not open the demo workspace', 'guest_unavailable')
    if (v.logo_url !== DEMO_PHOTO) { await db.update(vendors).set({ logo_url: DEMO_PHOTO }).where(eq(vendors.id, v.id)); v = { ...v, logo_url: DEMO_PHOTO } } // the shared demo always shows Raju's headshot
    return v
  }

  r.post('/signup', async (c) => {
    if (demoMode) throw new ApiError(403, 'Use Continue as Guest in the demo', 'demo_only')
    const b = await jsonBody(c)
    const email = str(b.email).trim().toLowerCase()
    const business_name = str(b.business_name).trim()
    const phone = normalizePhone(b.phone)
    if (!EMAIL.test(email)) throw bad('Enter a valid email')
    if (str(b.password).length < 6) throw bad('Use at least 6 characters for the password')
    if (business_name.length < 2) throw bad('Enter your business name')
    if (!phone) throw bad('Enter a valid 10-digit mobile number')

    logSecurity('signup', clientIp(c))
    const [taken] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.email, email))
    if (taken) throw new ApiError(409, 'An account with this email already exists', 'email_taken')

    const base = slugify(business_name)
    let slug = base
    for (let i = 2; ; i++) {
      const [hit] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.slug, slug))
      if (!hit) break
      slug = `${base}-${i}`
    }
    let [vendor] = await db.insert(vendors).values({ email, password_hash: await hashPassword(str(b.password)), business_name, phone, slug }).returning()
    vendor = await withSampleData(vendor)
    return c.json({ token: await signToken(vendor.id), vendor: vendorView(vendor) }, 201)
  })

  // `email` may also be a plain username such as "admin".
  r.post('/login', rateLimit('login', 15), async (c) => {
    const b = await jsonBody(c)
    const [vendor] = await db.select().from(vendors).where(eq(vendors.email, str(b.email).trim().toLowerCase()))
    // verify against a dummy hash when the account is missing so timing doesn't reveal which emails exist
    const ok = vendor ? await verifyPassword(str(b.password), vendor.password_hash) : (await verifyPassword('x', 'scrypt$00$00'), false)
    if (!vendor || !ok) { logSecurity('login_fail', clientIp(c)); throw new ApiError(401, 'Invalid email or password', 'invalid_credentials') }
    const fresh = await withSampleData(vendor) // no-op unless this is a sample-data account that is still empty
    return c.json({ token: await signToken(fresh.id), vendor: vendorView(fresh) })
  })

  // POST /auth/guest — "Continue as Guest": a shared demo workspace with sample data (created on first use).
  // Everyone shares it, so it holds fake data only. Disable with ENABLE_GUEST_LOGIN=false.
  r.post('/guest', rateLimit('guest', 30), async (c) => {
    if (!config.enableGuestLogin) throw new ApiError(404, 'Guest login is turned off', 'guest_disabled')
    const vendor = demoMode
      ? await db.transaction(async (tx) => {
          const { vendorId } = await seedDemo(tx as unknown as DB, { guestId: randomUUID() })
          return (await tx.select().from(vendors).where(eq(vendors.id, vendorId)))[0]
        })
      : await ensureGuestVendor()
    return c.json({ token: await signToken(vendor.id), vendor: vendorView(vendor) })
  })

  r.get('/voice-access', requireAuth, async (c) => {
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, c.get('vendorId')))
    // Public signups and guest sessions must not unlock paid Gemini access.
    const allowed = process.env.VOICE_ALLOWED_EMAILS?.split(',').map((email) => email.trim().toLowerCase()) ?? []
    if (!vendor || !allowed.includes(vendor.email)) throw new ApiError(403, 'Live voice access is unavailable', 'voice_access_denied')
    return c.json({ ok: true })
  })

  r.get('/me', requireAuth, async (c) => {
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, c.get('vendorId')))
    if (!vendor) throw new ApiError(401, 'Account not found', 'unauthorized')
    return c.json({ vendor: vendorView(vendor) })
  })

  r.patch('/me', requireAuth, async (c) => {
    const b = await jsonBody(c)
    const set: Partial<typeof vendors.$inferInsert> = { updated_at: new Date() }
    if (b.business_name !== undefined) {
      if (str(b.business_name).trim().length < 2) throw bad('Enter your business name')
      set.business_name = str(b.business_name).trim()
    }
    if (b.phone !== undefined) {
      const p = normalizePhone(b.phone)
      if (!p) throw bad('Enter a valid 10-digit mobile number')
      set.phone = p
    }
    if (b.brand_color !== undefined) {
      if (!/^#[0-9a-fA-F]{6}$/.test(str(b.brand_color))) throw bad('Brand colour must be a hex value like #2547E8')
      set.brand_color = str(b.brand_color)
    }
    if (b.welcome_message !== undefined) set.welcome_message = str(b.welcome_message).slice(0, 300) || null
    if (b.logo_url !== undefined) {
      // One small picture only: a JPG, PNG or WebP data URL. The app shrinks it to 256px first, so anything big is refused.
      const [cur] = await db.select({ email: vendors.email }).from(vendors).where(eq(vendors.id, c.get('vendorId')))
      if (cur?.email === DEMO_EMAIL) throw new ApiError(403, 'The demo shop picture cannot be changed', 'demo_locked') // the demo is shared by every visitor
      const v = str(b.logo_url)
      if (v && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw bad('Use a JPG, PNG or WebP picture')
      if (v.length > 300_000) throw bad('That picture is too big')
      set.logo_url = v || null
    }
    if (b.settings !== undefined) {
      if (!b.settings || typeof b.settings !== 'object') throw bad('settings must be an object')
      const [cur] = await db.select({ settings: vendors.settings }).from(vendors).where(eq(vendors.id, c.get('vendorId')))
      const next: Record<string, unknown> = { ...(cur?.settings ?? {}) }
      if ('vobiz_number' in b.settings) {
        const raw = str(b.settings.vobiz_number).trim()
        const n = raw ? normalizePhone(raw) : null
        if (raw && !n) throw bad('Enter a valid 10-digit Vobiz number')
        if (n) next.vobiz_number = n; else delete next.vobiz_number
      }
      if ('ai_callback_enabled' in b.settings) next.ai_callback_enabled = b.settings.ai_callback_enabled !== false
      set.settings = next
    }
    if (b.services !== undefined) {
      if (!Array.isArray(b.services)) throw bad('services must be a list')
      const seen = new Set<string>()
      const services: ServiceItem[] = []
      for (const s of b.services) {
        const name = str(s?.name).trim()
        const rate = Math.round(Number(s?.default_rate))
        if (!name) continue
        if (!Number.isFinite(rate) || rate < 0) throw bad(`Enter a valid rate for ${name}`)
        if (seen.has(name.toLowerCase())) throw bad(`"${name}" is listed twice`)
        seen.add(name.toLowerCase())
        services.push({ name, default_rate: rate })
      }
      set.services = services
    }
    const [vendor] = await db.update(vendors).set(set).where(eq(vendors.id, c.get('vendorId'))).returning()
    if (!vendor) throw new ApiError(401, 'Account not found', 'unauthorized')
    return c.json({ vendor: vendorView(vendor) })
  })

  return r
}
