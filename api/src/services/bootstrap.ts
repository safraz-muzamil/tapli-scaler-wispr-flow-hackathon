// Runs once at server start, after migrations. Idempotent.
//  1. Legacy rename: the original sample-data account legacy-admin@demo.invalid becomes the username "admin".
//  2. Optional: if ADMIN_PASSWORD is set (in the host's environment, never in the repo), make sure the "admin"
//     account exists with that password and sample data. Without it, existing passwords are never touched.
import { eq } from 'drizzle-orm'
import type { DB } from '../db/client'
import { vendors } from '../db/schema'
import { config } from '../config'
import { hashPassword, verifyPassword } from '../lib/password'
import { populateSampleData } from '../db/seed'

export const ADMIN_USERNAME = 'admin'
export const LEGACY_ADMIN_EMAIL = 'legacy-admin@demo.invalid'

export async function bootstrapAdmin(db: DB, log: (m: string) => void = console.log) {
  const find = async (email: string) => (await db.select().from(vendors).where(eq(vendors.email, email)))[0]

  const legacy = await find(LEGACY_ADMIN_EMAIL)
  if (legacy && !(await find(ADMIN_USERNAME))) {
    await db.update(vendors).set({ email: ADMIN_USERNAME, updated_at: new Date() }).where(eq(vendors.id, legacy.id))
    log(`Renamed ${LEGACY_ADMIN_EMAIL} to username "${ADMIN_USERNAME}"`)
  }

  const pw = config.adminPassword
  if (!pw) return
  if (pw.length < 6) { log('ADMIN_PASSWORD ignored: use at least 6 characters'); return }

  let admin = await find(ADMIN_USERNAME)
  if (!admin) {
    ;[admin] = await db.insert(vendors).values({
      email: ADMIN_USERNAME, password_hash: await hashPassword(pw), business_name: 'Admin Workshop', phone: '911000000019', slug: 'admin-workshop',
    }).returning()
    log(`Created "${ADMIN_USERNAME}" account`)
  } else if (!(await verifyPassword(pw, admin.password_hash))) {
    await db.update(vendors).set({ password_hash: await hashPassword(pw), updated_at: new Date() }).where(eq(vendors.id, admin.id))
    log(`Updated "${ADMIN_USERNAME}" password from ADMIN_PASSWORD`)
  }
  const r = await populateSampleData(db, admin)
  if (r.populated) log('Loaded sample data into "admin"')
}
