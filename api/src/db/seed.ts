// Sample data. Two entry points:
//   populateSampleData(db, v)  fills ANY existing vendor with the same sample leads/orders/expenses (used for contact@demo.invalid)
// Both are idempotent. `npm run db:seed -- --reset` wipes and re-seeds the demo vendor (see seed-cli.ts).
import { and, count, eq, inArray, isNull, notInArray } from 'drizzle-orm'
import type { DB } from './client'
import { calls, clients, events, expenses, leads, orders, payments, quotes, vendors, type QuoteItemRow } from './schema'
import { hashPassword } from '../lib/password'
import { newToken } from '../lib/token'
import { addDaysISO, todayISO } from '../lib/dates'
import { discountAmount } from '../lib/money'
import { outcomeOf, type CallResult } from '../lib/voice-rules'

export const DEMO_EMAIL = 'shop@demo.invalid'
export const DEMO_PASSWORD = newToken('', 48)
export const isDemoEmail = (email: string) => email === DEMO_EMAIL || /^guest-[a-f0-9-]+@demo\.invalid$/.test(email)
/** Raju's headshot, served by the website from app/public/avatars. */
export const DEMO_PHOTO = '/favicon.svg'

const day = (offset: number) => addDaysISO(todayISO(), offset)
const at = (daysAgo: number, hour = 11) => { const d = new Date(Date.now() - daysAgo * 86_400_000); d.setHours(hour, 0, 0, 0); return d }
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000)

const SERVICES = [
  ['AC General Service (Split)', 899], ['AC Deep Jet Wash', 1499], ['Gas Refill R32', 3500], ['Gas Refill R22', 2800],
  ['AC Installation (Split)', 1800], ['AC Uninstallation', 700], ['Compressor Replacement', 6500], ['PCB Repair', 3200],
  ['Fan Motor Replacement', 2400], ['Copper Piping Kit', 600], ['Annual Maintenance Contract', 3600], ['Inspection / Visit Charge', 300],
] as const

type Item = [string, number, number] // name, qty, rupees

type VendorRow = typeof vendors.$inferSelect

/** The shared guest/demo vendor. Creates it with sample data if missing (or recreates it with opts.reset). */
export async function seedDemo(db: DB, opts: { reset?: boolean; guestId?: string } = {}) {
  const email = opts.guestId ? `guest-${opts.guestId}@demo.invalid` : DEMO_EMAIL
  const [existing] = await db.select().from(vendors).where(eq(vendors.email, email))
  if (existing && !opts.reset) return { created: false, vendorId: existing.id }
  if (existing) await db.delete(vendors).where(eq(vendors.id, existing.id))

  const [v] = await db.insert(vendors).values({
    email, password_hash: await hashPassword(DEMO_PASSWORD), business_name: 'Raju AC Repair', phone: '911000000001', slug: opts.guestId ? `demo-${opts.guestId}` : 'raju-ac-repair', logo_url: DEMO_PHOTO,
    welcome_message: 'Namaste! AC not cooling? Book a visit in 30 seconds — we message you on WhatsApp within the hour.',
    services: SERVICES.map(([name, rupees]) => ({ name, default_rate: rupees * 100 })),
    settings: { pine_labs_enabled: false },
  }).returning()
  const r = await populateSampleData(db, v)
  return { created: true, vendorId: v.id, orders: r.orders }
}

/**
 * Add sample leads, quotes, orders, payments and expenses to an existing vendor. Does nothing if the vendor already has
 * any leads, so it can never pile sample rows on top of real data. Also fills in the service catalogue if it is empty.
 */
export async function populateSampleData(db: DB, v: VendorRow): Promise<{ populated: boolean; orders: number }> {
  const [{ n }] = await db.select({ n: count() }).from(leads).where(eq(leads.vendor_id, v.id))
  if (n > 0) return { populated: false, orders: 0 }
  if (!(v.services ?? []).length) {
    await db.update(vendors).set({ services: SERVICES.map(([name, rupees]) => ({ name, default_rate: rupees * 100 })), updated_at: new Date() }).where(eq(vendors.id, v.id))
  }

  const ev = (type: 'lead' | 'order' | 'payment', id: string, action: string, created_at: Date, details: Record<string, unknown> | null = null) =>
    db.insert(events).values({ vendor_id: v.id, entity_type: type, entity_id: id, action, details, created_at })

  async function mkLead(p: { name: string; phone: string; service: string | null; status: string; source?: string; created: Date; event?: number; follow?: number; notes?: string; utm?: string }) {
    const [l] = await db.insert(leads).values({
      vendor_id: v.id, name: p.name, phone: p.phone, service: p.service, status: p.status, source: p.source ?? 'manual',
      event_date: p.event != null ? day(p.event) : null, follow_up_date: p.follow != null ? day(p.follow) : null, notes: p.notes ?? null,
      utm_source: p.utm ?? null, created_at: p.created, updated_at: p.created,
    }).returning()
    await db.insert(clients).values({ vendor_id: v.id, name: p.name, phone: p.phone }).onConflictDoNothing()
    await ev('lead', l.id, 'created', p.created, { source: l.source })
    return l
  }
  async function mkQuote(leadId: string, items: Item[], created: Date, o: { discount?: { type: 'flat' | 'percent'; value: number }; status?: string } = {}) {
    const rows: QuoteItemRow[] = items.map(([name, qty, r]) => ({ name, qty, rate: r * 100, amount: qty * r * 100 }))
    const subtotal = rows.reduce((s, i) => s + i.amount, 0)
    const total = subtotal - discountAmount(subtotal, o.discount?.type, o.discount?.value)
    const [q] = await db.insert(quotes).values({
      lead_id: leadId, vendor_id: v.id, token: newToken('q'), items: rows, subtotal, discount_type: o.discount?.type ?? null, discount_value: o.discount?.value ?? null,
      total_amount: total, notes: 'Valid for 7 days. 30-day service warranty on parts replaced.', status: o.status ?? 'sent', created_at: created,
    }).returning()
    await ev('lead', leadId, 'quoted', created, { amount: total, quote_id: q.id })
    return q
  }

  // ---- open pipeline
  await mkLead({ name: 'Anita Deshmukh', phone: '911000000002', service: 'AC General Service (Split)', status: 'new', source: 'ai_call', created: hoursAgo(2), event: 1, notes: 'Bedroom split AC not cooling. Missed call — AI callback captured the details.' })
  await mkLead({ name: 'Vikram Rao', phone: '911000000003', service: 'Gas Refill R32', status: 'new', source: 'ad:instagram', utm: 'instagram', created: hoursAgo(4), event: 2 })
  await mkLead({ name: 'Sunita Kulkarni', phone: '911000000004', service: 'AC Installation (Split)', status: 'new', created: hoursAgo(5), event: 3 })
  await mkLead({ name: 'Mohan Das', phone: '911000000005', service: 'Compressor Replacement', status: 'follow_up', created: at(3), follow: 0, notes: 'Checking with his landlord.' })
  await mkLead({ name: 'Farhan Sheikh', phone: '911000000006', service: 'AC Deep Jet Wash', status: 'follow_up', source: 'ai_call', created: at(2), follow: 1 })
  const priya = await mkLead({ name: 'Priya Nair', phone: '911000000007', service: 'AC Deep Jet Wash', status: 'quoted', source: 'booknow', created: at(2), event: 4, notes: '3 split ACs in a 3BHK.' })
  await mkQuote(priya.id, [['AC Deep Jet Wash', 3, 1499], ['AC General Service (Split)', 3, 899]], at(2, 15), { discount: { type: 'flat', value: 29700 } })
  const lakshmi = await mkLead({ name: 'Lakshmi Iyer', phone: '911000000008', service: 'Annual Maintenance Contract', status: 'quoted', created: at(5), event: 6, notes: 'AMC for 4 ACs in her boutique.' })
  await mkQuote(lakshmi.id, [['Annual Maintenance Contract', 4, 3600], ['Inspection / Visit Charge', 4, 300]], at(4, 12), { discount: { type: 'percent', value: 1000 } })
  const rohit = await mkLead({ name: 'Rohit Malhotra', phone: '911000000009', service: 'Compressor Replacement', status: 'ready', source: 'booknow', created: at(4), event: 2 })
  await mkQuote(rohit.id, [['Compressor Replacement', 1, 6500], ['Gas Refill R32', 1, 3500], ['Inspection / Visit Charge', 1, 400]], at(3, 10), { status: 'accepted' })
  const deepak = await mkLead({ name: 'Deepak Tiwari', phone: '911000000010', service: 'PCB Repair', status: 'lost', created: at(9), notes: 'Went with another vendor.' })
  await mkQuote(deepak.id, [['PCB Repair', 1, 3200], ['Inspection / Visit Charge', 1, 300]], at(8))
  await mkLead({ name: 'Kavita Menon', phone: '911000000011', service: null, status: 'draft', created: at(1) })

  // ---- converted leads -> orders
  let orderNo = 0
  async function mkOrder(p: {
    name: string; phone: string; service: string; source?: string; utm?: string; leadAge: number; orderAge: number; status: string; items: Item[]
    discount?: { type: 'flat' | 'percent'; value: number }; nextPay: number | null; event?: number
    pays?: { rupees: number; method: string; age: number; status?: string }[]; exps?: { d: string; r: number; age: number }[]
  }) {
    const l = await mkLead({ name: p.name, phone: p.phone, service: p.service, status: 'converted', source: p.source, utm: p.utm, created: at(p.leadAge), event: p.event })
    const q = await mkQuote(l.id, p.items, at(p.orderAge + 1), { discount: p.discount, status: 'accepted' })
    const [o] = await db.insert(orders).values({
      vendor_id: v.id, lead_id: l.id, quote_id: q.id, token: newToken('o'), client_name: p.name, client_phone: p.phone, service: p.service, status: p.status,
      total_amount: q.total_amount, event_date: l.event_date, next_payment_date: p.nextPay != null ? day(p.nextPay) : null, created_at: at(p.orderAge), updated_at: at(Math.max(0, p.orderAge - 1)),
    }).returning()
    orderNo++
    await ev('lead', l.id, 'converted', at(p.orderAge), { order_id: o.id })
    await ev('order', o.id, 'created', at(p.orderAge), { total: o.total_amount, lead_id: l.id })
    for (const pay of p.pays ?? []) {
      const when = at(pay.age, 14)
      const paid = (pay.status ?? 'paid') === 'paid'
      const [row] = await db.insert(payments).values({
        order_id: o.id, vendor_id: v.id, amount: pay.rupees * 100, method: pay.method, status: pay.status ?? 'paid', date: when, created_at: when,
        pine_link_id: pay.method === 'pine_labs' ? `plink_${newToken('', 8)}` : null, pine_link_url: pay.method === 'pine_labs' ? `/checkout/pl/${newToken('', 8)}` : null,
        reference: pay.method === 'upi' ? `UTR${Math.floor(Math.random() * 9e11 + 1e11)}` : null,
      }).returning()
      await ev('payment', row.id, paid ? 'paid' : 'link_sent', when, { order_id: o.id, amount: row.amount, method: row.method })
      await ev('order', o.id, paid ? 'payment_received' : 'payment_link_sent', when, { amount: row.amount, method: row.method })
    }
    for (const e of p.exps ?? []) {
      await db.insert(expenses).values({ order_id: o.id, vendor_id: v.id, description: e.d, amount: e.r * 100, date: day(-e.age) })
      await ev('order', o.id, 'expense_added', at(e.age), { description: e.d, amount: e.r * 100 })
    }
  }

  await mkOrder({ name: 'Rajesh Khanna', phone: '911000000012', service: 'Compressor Replacement', leadAge: 16, orderAge: 14, status: 'partly_paid', nextPay: -3, event: -12,
    items: [['Compressor Replacement', 1, 6500], ['Gas Refill R32', 1, 3500]], pays: [{ rupees: 5000, method: 'upi', age: 14 }],
    exps: [{ d: 'Compressor (Copeland 1.5T)', r: 4200, age: 11 }, { d: 'Helper wages', r: 500, age: 11 }] })
  await mkOrder({ name: 'Meera Joshi', phone: '911000000013', service: 'AC Installation (Split)', source: 'booknow', leadAge: 12, orderAge: 10, status: 'paid', nextPay: null, event: -6,
    items: [['AC Installation (Split)', 2, 1800], ['Copper Piping Kit', 2, 600]], pays: [{ rupees: 4800, method: 'cash', age: 5 }], exps: [{ d: 'Copper pipes & insulation', r: 700, age: 6 }] })
  await mkOrder({ name: 'Sanjay Verma', phone: '911000000014', service: 'Annual Maintenance Contract', source: 'ai_call', leadAge: 15, orderAge: 12, status: 'partly_paid', nextPay: 4,
    items: [['Annual Maintenance Contract', 1, 3600], ['AC General Service (Split)', 3, 899]], discount: { type: 'flat', value: 29700 }, pays: [{ rupees: 2000, method: 'upi', age: 12 }] })
  await mkOrder({ name: 'Pooja Reddy', phone: '911000000015', service: 'AC Deep Jet Wash', source: 'ad:instagram', utm: 'instagram', leadAge: 4, orderAge: 1, status: 'advance_pending', nextPay: 0, event: 2,
    items: [['AC Deep Jet Wash', 2, 1499], ['AC General Service (Split)', 1, 899]] })
  await mkOrder({ name: 'Arvind Nambiar', phone: '911000000016', service: 'PCB Repair', source: 'booknow', leadAge: 28, orderAge: 24, status: 'completed', nextPay: null, event: -20,
    items: [['PCB Repair', 1, 3200], ['Fan Motor Replacement', 1, 2400]], pays: [{ rupees: 5600, method: 'card', age: 20 }], exps: [{ d: 'PCB board + fan motor parts', r: 3100, age: 21 }] })
  await mkOrder({ name: 'Gopal Krishnan', phone: '911000000017', service: 'Gas Refill R22', source: 'ad:google', utm: 'google', leadAge: 6, orderAge: 3, status: 'partly_paid', nextPay: 1, event: -1,
    items: [['Gas Refill R22', 2, 2800]], discount: { type: 'percent', value: 1000 },
    pays: [{ rupees: 2500, method: 'cash', age: 2 }, { rupees: 2540, method: 'pine_labs', age: 0, status: 'pending' }], exps: [{ d: 'R22 gas cylinder (refill share)', r: 3200, age: 2 }] })
  await mkOrder({ name: 'Divya Shah', phone: '911000000018', service: 'AC General Service (Split)', source: 'ai_call', leadAge: 9, orderAge: 8, status: 'cancelled', nextPay: null,
    items: [['AC General Service (Split)', 4, 899], ['Inspection / Visit Charge', 1, 300]] })
  await mkOrder({ name: 'Meera Joshi', phone: '911000000013', service: 'AC Deep Jet Wash', leadAge: 36, orderAge: 33, status: 'partly_paid', nextPay: -10, event: -28,
    items: [['AC Deep Jet Wash', 3, 1499]], pays: [{ rupees: 1000, method: 'upi', age: 30 }], exps: [{ d: 'Chemicals & water', r: 600, age: 28 }] })

  await db.update(clients).set({ address: 'Indiranagar, Bengaluru', notes: 'Repeat customer. Always pays by UPI.' }).where(and(eq(clients.vendor_id, v.id), eq(clients.phone, '911000000012')))
  return { populated: true, orders: orderNo }
}


/** Bump this to rebuild the guest workspace's sample call log the next time it is opened. */
const DEMO_CALLS_VERSION = 3

// Newest first. Every kind of ending AI Receptionist can have, so the call log shows each one. `lead` is the sample customer that call added.
const DEMO_CALLS: { result: CallResult; lead?: number; service?: string; date?: number }[] = [
  { result: 'customer_added', lead: 0 }, { result: 'wrong_number' }, { result: 'other_service', service: 'Plumbing' }, { result: 'no_answer' },
  { result: 'customer_added', lead: 1 }, { result: 'declined' }, { result: 'other_date', service: 'Gas Refill R32', date: 9 }, { result: 'skipped_known' },
  { result: 'not_needed' }, { result: 'asked_after', service: 'AC Installation (Split)' }, { result: 'customer_added', lead: 2 }, { result: 'voicemail' },
  { result: 'other_language' }, { result: 'skipped_hours' }, { result: 'hung_up' }, { result: 'busy' },
  { result: 'customer_added', lead: 3 }, { result: 'skipped_landline' }, { result: 'not_needed' }, { result: 'no_answer' },
  { result: 'skipped_not_interested' }, { result: 'declined' }, { result: 'wrong_number' }, { result: 'skipped_duplicate' },
]

/**
 * Sample AI Receptionist call log for the guest workspace: one line for every call, whatever it ended as.
 * Rebuilt when DEMO_CALLS_VERSION changes; never touches a workspace that is not the guest one.
 */
export async function ensureDemoCalls(db: DB, vendorId: string) {
  const [v] = await db.select().from(vendors).where(eq(vendors.id, vendorId))
  if (!v || !isDemoEmail(v.email)) return
  const settings = (v.settings ?? {}) as Record<string, unknown>
  const [{ n }] = await db.select({ n: count() }).from(calls).where(eq(calls.vendor_id, vendorId))
  if (n > 0 && settings.demo_calls_version === DEMO_CALLS_VERSION) return
  await db.delete(calls).where(eq(calls.vendor_id, vendorId))

  const aiLeads = (await db.select().from(leads).where(and(eq(leads.vendor_id, vendorId), eq(leads.source, 'ai_call'), isNull(leads.deleted_at)))).sort((a, b) => +b.created_at - +a.created_at)
  const rows = DEMO_CALLS.map((c, i) => {
    const out = outcomeOf(c.result)
    const lead = c.lead !== undefined ? aiLeads[c.lead] : undefined
    return {
      vendor_id: vendorId, lead_id: lead?.id ?? null, direction: 'outbound',
      to_number: lead?.phone ?? `9198${String(40000000 + i * 137531).slice(0, 8)}`,
      status: out === 'picked_up' ? 'completed' : out === 'declined' ? 'declined' : out === 'skipped' ? 'skipped' : 'failed',
      duration_seconds: out === 'picked_up' ? (c.result === 'hung_up' ? 12 : 45 + ((i * 37) % 110)) : out === 'declined' ? 4 + (i % 5) : 0,
      extracted_data: { result: c.result, service: lead?.service ?? c.service, date: c.date !== undefined ? day(c.date) : undefined },
      created_at: at(Math.floor(i / 2), 9 + (i % 8)),
    }
  })
  await db.insert(calls).values(rows)
  await db.update(vendors).set({ settings: { ...settings, demo_calls_version: DEMO_CALLS_VERSION } }).where(eq(vendors.id, vendorId))
}

/** Old Customers demo: four people with call-again dates around today, so "Due now" is never empty. Only when none are set yet. */
async function seedOldCustomers(db: DB, vendorId: string, today: string) {
  const cs = await db.select().from(clients).where(eq(clients.vendor_id, vendorId))
  if (cs.some((c) => c.call_again_date || c.call_again_off)) return
  const os = await db.select().from(orders).where(and(eq(orders.vendor_id, vendorId), notInArray(orders.status, ['cancelled'])))
  const withWork = new Set(os.map((o) => o.client_phone))
  const picks = [...cs.filter((c) => withWork.has(c.phone)), ...cs.filter((c) => !withWork.has(c.phone))].slice(0, 4)
  const days = [-9, 0, 14, 60]
  for (const [i, c] of picks.entries()) await db.update(clients).set({ call_again_date: addDaysISO(today, days[i]) }).where(eq(clients.id, c.id))
}

const lastTouched = new Map<string, number>()
/**
 * Keep the guest workspace's "Today" list full. Sample dates are set once when the demo is created, so a few days later nothing
 * would be due. This moves two follow-ups, two payments and three new customers to today. Idempotent, at most once an hour.
 */
export async function refreshDemoToday(db: DB, vendorId: string) {
  if (Date.now() - (lastTouched.get(vendorId) ?? 0) < 3_600_000) return
  const [v] = await db.select().from(vendors).where(eq(vendors.id, vendorId))
  if (!v || !isDemoEmail(v.email)) return
  lastTouched.set(vendorId, Date.now())
  const today = todayISO()
  const mine = and(eq(leads.vendor_id, vendorId), isNull(leads.deleted_at))
  const follow = await db.select().from(leads).where(and(mine, eq(leads.status, 'follow_up')))
  for (const l of follow.slice(0, 2)) await db.update(leads).set({ follow_up_date: today }).where(eq(leads.id, l.id))
  const open = await db.select().from(orders).where(and(eq(orders.vendor_id, vendorId), inArray(orders.status, ['new', 'advance_pending', 'partly_paid'])))
  for (const o of open.slice(0, 2)) await db.update(orders).set({ next_payment_date: today }).where(eq(orders.id, o.id))
  await seedOldCustomers(db, vendorId, today)
  const fresh = await db.select().from(leads).where(and(mine, eq(leads.status, 'new')))
  for (const [i, l] of fresh.slice(0, 3).entries()) await db.update(leads).set({ created_at: new Date(Date.now() - (5 + i * 10) * 60_000) }).where(eq(leads.id, l.id))
}
