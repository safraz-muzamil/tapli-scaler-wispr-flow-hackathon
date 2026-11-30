// In-memory mock database, persisted to localStorage so public pages opened in a new tab
// (/q/:token, /o/:token, /b/:slug) see the same data as the vendor app. Replaced wholesale by
// the real backend later — nothing outside src/mocks reads this directly.
import type {
  EventLog, Expense, Lead, Order, Payment, Quote, QuoteDiscount, Vendor,
} from '@/types'
import { addDays, toDateOnly } from '@/lib/dates'

export interface RawOrder extends Omit<Order, 'collected' | 'due' | 'expenses_total' | 'net_profit'> {
  notes: string | null
}

export interface SourceBaseline { leads: number; quoted: number; converted: number; value: number }

export interface DB {
  version: number
  vendor: Vendor
  leads: (Lead & { deleted?: boolean })[]
  quotes: Quote[]
  orders: RawOrder[]
  payments: Payment[]
  expenses: Expense[]
  events: EventLog[]
  clientMeta: Record<string, { name?: string; address?: string | null; notes?: string | null }>
  funnel: { opened: number; started: number }
  /** archived lead history so the analytics screens have realistic volume */
  baseline: Record<string, SourceBaseline>
  counters: { order: number; quote: number; seq: number }
}

const STORAGE_KEY = 'tapli.mockdb.v1'
const VERSION = 1

const rnd = (n = 10) => {
  const a = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]
  return s
}
export const newToken = (prefix = '') => prefix + rnd(10)
export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${rnd(16)}`

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const daysAgo = (d: number, hour = 11, min = 0) => {
  const x = new Date()
  x.setDate(x.getDate() - d)
  x.setHours(hour, min, 0, 0)
  return x.toISOString()
}
const dayISO = (offset: number) => toDateOnly(addDays(new Date(), offset))

type ItemSpec = [name: string, qty: number, rupees: number]

function buildSeed(): DB {
  const vendor: Vendor = {
    id: 'vendor-0001',
    email: 'raju@rajuac.in',
    is_guest: true,
    business_name: 'Raju AC Repair',
    phone: '919845012345',
    slug: 'raju-ac-repair',
    brand_color: '#2547E8',
    logo_url: null,
    welcome_message: 'Namaste! AC not cooling? Book a visit in 30 seconds — we message you on WhatsApp within the hour.',
    services: [
      { name: 'AC General Service (Split)', default_rate: 89900 },
      { name: 'AC Deep Jet Wash', default_rate: 149900 },
      { name: 'Gas Refill R32', default_rate: 350000 },
      { name: 'Gas Refill R22', default_rate: 280000 },
      { name: 'AC Installation (Split)', default_rate: 180000 },
      { name: 'AC Uninstallation', default_rate: 70000 },
      { name: 'Compressor Replacement', default_rate: 650000 },
      { name: 'PCB Repair', default_rate: 320000 },
      { name: 'Fan Motor Replacement', default_rate: 240000 },
      { name: 'Copper Piping Kit', default_rate: 60000 },
      { name: 'Annual Maintenance Contract', default_rate: 360000 },
      { name: 'Inspection / Visit Charge', default_rate: 30000 },
    ],
    settings: { pine_labs_enabled: true, whatsapp_number: '919845012345' },
  }

  const leads: DB['leads'] = []
  const quotes: Quote[] = []
  const orders: RawOrder[] = []
  const payments: Payment[] = []
  const expenses: Expense[] = []
  const events: EventLog[] = []
  const counters = { order: 1000, quote: 2000, seq: 0 }
  let n = 0
  const next = (p: string) => `${p}-${String(++n).padStart(4, '0')}`

  const ev = (entity_type: EventLog['entity_type'], entity_id: string, action: string, created_at: string, details: EventLog['details'] = null) =>
    events.push({ id: next('evt'), entity_type, entity_id, action, details, created_at })

  const lead = (p: Partial<Lead> & Pick<Lead, 'name' | 'phone' | 'status' | 'source'>, created: string): Lead => {
    const l: Lead = {
      id: next('lead'),
      service: null,
      event_date: null,
      notes: null,
      quote_amount: null,
      quote_id: null,
      follow_up_date: null,
      created_at: created,
      updated_at: created,
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      order_id: null,
      ...p,
    }
    leads.push(l)
    ev('lead', l.id, 'created', created, { source: l.source })
    return l
  }

  const quote = (l: Lead, items: ItemSpec[], opts: { discount?: QuoteDiscount; notes?: string; status?: Quote['status']; createdAt: string }): Quote => {
    const its = items.map(([name, qty, r]) => ({ name, qty, rate: r * 100, amount: qty * r * 100 }))
    const subtotal = its.reduce((s, i) => s + i.amount, 0)
    const d = opts.discount ?? null
    const disc = d ? (d.type === 'flat' ? d.value : Math.round((subtotal * d.value) / 10000)) : 0
    const q: Quote = {
      id: next('quote'),
      lead_id: l.id,
      token: newToken('q'),
      items: its,
      subtotal,
      discount_type: d?.type ?? null,
      discount_value: d?.value ?? null,
      total_amount: subtotal - disc,
      notes: opts.notes ?? 'Valid for 7 days. 30-day service warranty on parts replaced.',
      status: opts.status ?? 'sent',
      number: `Q-${++counters.quote}`,
      created_at: opts.createdAt,
    }
    quotes.push(q)
    l.quote_id = q.id
    l.quote_amount = q.total_amount
    ev('lead', l.id, 'quoted', opts.createdAt, { amount: q.total_amount, quote_id: q.id })
    return q
  }

  // ---------- Open pipeline ----------
  lead({ name: 'Anita Deshmukh', phone: '919845671234', service: 'AC General Service (Split)', status: 'new', source: 'ai_call',
    event_date: dayISO(1), notes: 'Bedroom split AC not cooling properly. Missed call at 2:14 PM — AI callback captured the details. Prefers morning slot.' }, hoursAgo(2))
  lead({ name: 'Vikram Rao', phone: '919880023456', service: 'Gas Refill R32', status: 'new', source: 'ad:instagram', utm_source: 'instagram', utm_medium: 'ad', utm_campaign: 'diwali',
    event_date: dayISO(2), notes: 'AC runs but air is warm. Came from the Instagram bio link.' }, hoursAgo(4))
  lead({ name: 'Sunita Kulkarni', phone: '919822198765', service: 'AC Installation (Split)', status: 'new', source: 'manual',
    event_date: dayISO(3), notes: 'New 1.5 ton Daikin purchased. Needs installation with 3m copper piping.' }, hoursAgo(5))
  lead({ name: 'Mohan Das', phone: '919740012987', service: 'Compressor Replacement', status: 'follow_up', source: 'manual', follow_up_date: dayISO(0),
    notes: 'Quote discussed on call, wants to check with his landlord first.' }, daysAgo(3))
  lead({ name: 'Farhan Sheikh', phone: '919892233445', service: 'AC Deep Jet Wash', status: 'follow_up', source: 'ai_call', follow_up_date: dayISO(1),
    notes: 'Asked to call back after Friday prayers.' }, daysAgo(2))
  lead({ name: 'Kiran Bhatt', phone: '919833311009', service: 'PCB Repair', status: 'follow_up', source: 'ad:facebook', utm_source: 'facebook', follow_up_date: dayISO(-1),
    notes: 'Outdoor unit PCB blinking error E6.' }, daysAgo(4))

  const priya = lead({ name: 'Priya Nair', phone: '919901122334', service: 'AC Deep Jet Wash', status: 'quoted', source: 'booknow', event_date: dayISO(4),
    notes: '3 split ACs in a 3BHK. Wants all serviced on the same day.' }, daysAgo(2))
  quote(priya, [['AC Deep Jet Wash', 3, 1499], ['AC General Service (Split)', 3, 899]], { discount: { type: 'flat', value: 29700 }, createdAt: daysAgo(2, 15) })
  const harish = lead({ name: 'Harish Gupta', phone: '919811177889', service: 'Gas Refill R22', status: 'quoted', source: 'ad:facebook', utm_source: 'facebook', event_date: dayISO(2),
    notes: 'Old Voltas AC, R22 gas. Wants leak check too.' }, daysAgo(3))
  quote(harish, [['Gas Refill R22', 1, 2800], ['Inspection / Visit Charge', 1, 300], ['Copper Piping Kit', 1, 400]], { createdAt: daysAgo(3, 18) })
  const lakshmi = lead({ name: 'Lakshmi Iyer', phone: '919886677001', service: 'Annual Maintenance Contract', status: 'quoted', source: 'manual', event_date: dayISO(6),
    notes: 'AMC for 4 ACs in her boutique.' }, daysAgo(5))
  quote(lakshmi, [['Annual Maintenance Contract', 4, 3600], ['Inspection / Visit Charge', 4, 300]], { discount: { type: 'percent', value: 1000 }, createdAt: daysAgo(4, 12) })

  const rohit = lead({ name: 'Rohit Malhotra', phone: '919810099123', service: 'Compressor Replacement', status: 'ready', source: 'booknow', event_date: dayISO(2),
    notes: 'Approved the quote on WhatsApp, waiting to confirm slot.' }, daysAgo(4))
  quote(rohit, [['Compressor Replacement', 1, 6500], ['Gas Refill R32', 1, 3500], ['Inspection / Visit Charge', 1, 400]], { status: 'accepted', createdAt: daysAgo(3, 10) })
  const neha = lead({ name: 'Neha Bansal', phone: '919899900112', service: 'AC General Service (Split)', status: 'ready', source: 'ai_call', event_date: dayISO(1) }, daysAgo(2))
  quote(neha, [['AC General Service (Split)', 2, 899], ['Fan Motor Replacement', 1, 2400], ['Inspection / Visit Charge', 1, 100]], { status: 'accepted', createdAt: daysAgo(1, 16) })

  const deepak = lead({ name: 'Deepak Tiwari', phone: '919822277665', service: 'PCB Repair', status: 'lost', source: 'manual', notes: 'Went with another vendor — found it ₹1,500 cheaper.' }, daysAgo(9))
  quote(deepak, [['PCB Repair', 1, 3200], ['Inspection / Visit Charge', 1, 300]], { createdAt: daysAgo(8) })
  lead({ name: 'Imran Qureshi', phone: '919870055443', service: 'AC Installation (Split)', status: 'lost', source: 'ad:google', utm_source: 'google', notes: 'Not reachable after 3 attempts.' }, daysAgo(12))
  lead({ name: 'Kavita Menon', phone: '919845500987', service: null, status: 'draft', source: 'manual', notes: 'Saved from a call — service details to confirm.' }, daysAgo(1))
  lead({ name: 'Suresh Patil', phone: '919823388776', service: 'AC Uninstallation', status: 'draft', source: 'manual' }, daysAgo(1, 9))

  // ---------- Converted leads → orders ----------
  type OrderSpec = {
    name: string; phone: string; service: string; source: Lead['source']; utm?: string
    leadAge: number; items: ItemSpec[]; discount?: QuoteDiscount; status: RawOrder['status']
    event?: number; nextPay: number | null; orderAge: number
    pays: { rupees: number; method: Payment['method']; age: number; status?: Payment['status'] }[]
    exps: { d: string; r: number; age: number }[]
  }
  const mk = (s: OrderSpec) => {
    const l = lead({ name: s.name, phone: s.phone, service: s.service, status: 'converted', source: s.source, utm_source: s.utm ?? null, event_date: s.event != null ? dayISO(s.event) : null }, daysAgo(s.leadAge))
    const q = quote(l, s.items, { discount: s.discount, status: 'accepted', createdAt: daysAgo(s.leadAge - 1 > 0 ? s.leadAge - 1 : s.orderAge + 1) })
    const o: RawOrder = {
      id: next('order'), order_number: ++counters.order, token: newToken('o'), lead_id: l.id, quote_id: q.id,
      client_name: s.name, client_phone: s.phone, service: s.service, status: s.status, total_amount: q.total_amount,
      next_payment_date: s.nextPay != null ? dayISO(s.nextPay) : null, event_date: l.event_date,
      created_at: daysAgo(s.orderAge), updated_at: daysAgo(Math.max(0, s.orderAge - 1)), notes: null,
    }
    orders.push(o)
    l.order_id = o.id
    ev('lead', l.id, 'converted', o.created_at, { order_id: o.id })
    ev('order', o.id, 'created', o.created_at, { total: o.total_amount, lead_id: l.id })
    for (const p of s.pays) {
      const pay: Payment = {
        id: next('pay'), order_id: o.id, amount: p.rupees * 100, method: p.method, status: p.status ?? 'paid',
        pine_link_id: p.method === 'pine_labs' ? `plink_${rnd(8)}` : null,
        pine_link_url: p.method === 'pine_labs' ? `https://pay.tapli.app/pl/${rnd(8)}` : null,
        reference: p.method === 'upi' ? `UTR${Math.floor(Math.random() * 9e11 + 1e11)}` : null,
        date: daysAgo(p.age, 14, 30), created_at: daysAgo(p.age, 14, 30),
      }
      payments.push(pay)
      ev('payment', pay.id, pay.status === 'paid' ? 'paid' : 'link_sent', pay.date, { order_id: o.id, amount: pay.amount, method: pay.method })
      ev('order', o.id, pay.status === 'paid' ? 'payment_received' : 'payment_link_sent', pay.date, { amount: pay.amount, method: pay.method })
    }
    for (const e of s.exps) {
      expenses.push({ id: next('exp'), order_id: o.id, description: e.d, amount: e.r * 100, date: dayISO(-e.age) })
      ev('order', o.id, 'expense_added', daysAgo(e.age), { description: e.d, amount: e.r * 100 })
    }
  }

  mk({ name: 'Rajesh Khanna', phone: '919820011122', service: 'Compressor Replacement', source: 'manual', leadAge: 16, orderAge: 14, status: 'partly_paid', nextPay: -3, event: -12,
    items: [['Compressor Replacement', 1, 6500], ['Gas Refill R32', 1, 3500]],
    pays: [{ rupees: 5000, method: 'upi', age: 14 }], exps: [{ d: 'Compressor (Copeland 1.5T)', r: 4200, age: 11 }, { d: 'Helper wages', r: 500, age: 11 }] })
  mk({ name: 'Meera Joshi', phone: '919890033344', service: 'AC Installation (Split)', source: 'booknow', leadAge: 12, orderAge: 10, status: 'paid', nextPay: null, event: -6,
    items: [['AC Installation (Split)', 2, 1800], ['Copper Piping Kit', 2, 600]],
    pays: [{ rupees: 4800, method: 'cash', age: 5 }], exps: [{ d: 'Copper pipes & insulation', r: 700, age: 6 }] })
  mk({ name: 'Sanjay Verma', phone: '919811155566', service: 'Annual Maintenance Contract', source: 'ai_call', leadAge: 15, orderAge: 12, status: 'partly_paid', nextPay: 4,
    items: [['Annual Maintenance Contract', 1, 3600], ['AC General Service (Split)', 3, 899]], discount: { type: 'flat', value: 29700 },
    pays: [{ rupees: 2000, method: 'upi', age: 12 }], exps: [] })
  mk({ name: 'Pooja Reddy', phone: '919900177788', service: 'AC Deep Jet Wash', source: 'ad:instagram', utm: 'instagram', leadAge: 4, orderAge: 1, status: 'advance_pending', nextPay: 0, event: 2,
    items: [['AC Deep Jet Wash', 2, 1499], ['AC General Service (Split)', 1, 899]], pays: [], exps: [] })
  mk({ name: 'Arvind Nambiar', phone: '919741188899', service: 'PCB Repair', source: 'booknow', leadAge: 28, orderAge: 24, status: 'completed', nextPay: null, event: -20,
    items: [['PCB Repair', 1, 3200], ['Fan Motor Replacement', 1, 2400]],
    pays: [{ rupees: 5600, method: 'card', age: 20 }], exps: [{ d: 'PCB board + fan motor parts', r: 3100, age: 21 }] })
  mk({ name: 'Tasneem Ali', phone: '919833322211', service: 'AC Installation (Split)', source: 'manual', leadAge: 3, orderAge: 0, status: 'new', nextPay: 7, event: 5,
    items: [['AC Installation (Split)', 1, 1800], ['AC Uninstallation', 1, 700]], pays: [], exps: [] })
  mk({ name: 'Gopal Krishnan', phone: '919886644455', service: 'Gas Refill R22', source: 'ad:google', utm: 'google', leadAge: 6, orderAge: 3, status: 'partly_paid', nextPay: 1, event: -1,
    items: [['Gas Refill R22', 2, 2800]], discount: { type: 'percent', value: 1000 },
    pays: [{ rupees: 2500, method: 'cash', age: 2 }, { rupees: 2540, method: 'pine_labs', age: 0, status: 'pending' }], exps: [{ d: 'R22 gas cylinder (refill share)', r: 3200, age: 2 }] })
  mk({ name: 'Divya Shah', phone: '919867755544', service: 'AC General Service (Split)', source: 'ai_call', leadAge: 9, orderAge: 8, status: 'cancelled', nextPay: null,
    items: [['AC General Service (Split)', 4, 899], ['Inspection / Visit Charge', 1, 300]], pays: [], exps: [] })
  mk({ name: 'Meera Joshi', phone: '919890033344', service: 'AC Deep Jet Wash', source: 'manual', leadAge: 36, orderAge: 33, status: 'partly_paid', nextPay: -10, event: -28,
    items: [['AC Deep Jet Wash', 3, 1499]],
    pays: [{ rupees: 1000, method: 'upi', age: 30 }], exps: [{ d: 'Chemicals & water', r: 600, age: 28 }] })
  mk({ name: 'Rajesh Khanna', phone: '919820011122', service: 'AC General Service (Split)', source: 'manual', leadAge: 50, orderAge: 46, status: 'completed', nextPay: null, event: -40,
    items: [['AC General Service (Split)', 2, 899]], pays: [{ rupees: 1798, method: 'cash', age: 40 }], exps: [] })

  // Final status events for open pipeline leads that moved
  const mohan = leads.find((l) => l.name === 'Mohan Das')!
  ev('lead', mohan.id, 'status_changed', daysAgo(2), { from: 'new', to: 'follow_up' })
  const rohitL = leads.find((l) => l.name === 'Rohit Malhotra')!
  ev('lead', rohitL.id, 'status_changed', daysAgo(2), { from: 'quoted', to: 'ready' })
  const deepakL = leads.find((l) => l.name === 'Deepak Tiwari')!
  ev('lead', deepakL.id, 'status_changed', daysAgo(5), { from: 'quoted', to: 'lost' })
  counters.seq = n

  return {
    version: VERSION,
    vendor,
    leads, quotes, orders, payments, expenses, events,
    clientMeta: {
      '919820011122': { address: 'Indiranagar, Bengaluru', notes: 'Repeat customer. Always pays by UPI. Prefers calls after 6 PM.' },
      '919890033344': { address: 'HSR Layout, Bengaluru', notes: 'Send reminders on WhatsApp, does not pick up calls.' },
      '919811155566': { address: 'Koramangala, Bengaluru' },
      '919900177788': { address: 'Whitefield, Bengaluru' },
      '919741188899': { address: 'Jayanagar, Bengaluru' },
    },
    funnel: { opened: 318, started: 112 },
    baseline: {
      booknow: { leads: 9, quoted: 6, converted: 4, value: 3820000 },
      ai_call: { leads: 5, quoted: 4, converted: 3, value: 2740000 },
      manual: { leads: 14, quoted: 9, converted: 6, value: 5360000 },
      'ad:instagram': { leads: 6, quoted: 4, converted: 2, value: 1450000 },
      'ad:facebook': { leads: 4, quoted: 3, converted: 1, value: 620000 },
      'ad:whatsapp': { leads: 8, quoted: 6, converted: 4, value: 1890000 },
      'ad:google': { leads: 7, quoted: 5, converted: 3, value: 2310000 },
      'ad:website': { leads: 2, quoted: 1, converted: 0, value: 0 },
      'ad:qr': { leads: 3, quoted: 2, converted: 1, value: 480000 },
    },
    counters,
  }
}

let db: DB | null = null

function load(): DB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      if (parsed.version === VERSION) return parsed
    }
  } catch { /* ignore */ }
  const fresh = buildSeed()
  persist(fresh)
  return fresh
}

function persist(d: DB) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)) } catch { /* quota / private mode */ }
}

export function getDB(): DB {
  if (!db) db = load()
  return db
}

/** Re-read from storage — used when another tab mutated data. */
export function reloadDB() {
  db = null
  return getDB()
}

export function saveDB() {
  if (db) persist(db)
}

export function resetDB() {
  db = buildSeed()
  persist(db)
}

export const DB_STORAGE_KEY = STORAGE_KEY
export const nextSeq = (prefix: string) => `${prefix}-${String(++getDB().counters.seq).padStart(4, '0')}`
export const nowISO = () => new Date().toISOString()
