// Mock REST router. Paths, query params, bodies and responses follow the PRD API contracts exactly,
// so swapping in the real backend is a base-URL change (see src/lib/api.ts), not a rewrite.
import type {
  AdLinksResponse, Client, ClientDetailData, EventLog, Expense, ExpensesResponse, Lead, LeadDetailData,
  LeadMachineStats, LeadStatus, Order, OrderDetailData, OrdersResponse, Payment, PaymentLinkResponse,
  PublicOrderResponse, PublicQuoteResponse, PublicVendor, Quote, QuoteDiscount, Stats, Task, Vendor, VoiceCall, VoiceSettings, VoiceStats,
} from '@/types'
import { daysFromToday, todayISO, toDateOnly, addDays } from '@/lib/dates'
import { normalizePhone } from '@/lib/formatPhone'
import { getDB, newToken, nextSeq, nowISO, reloadDB, resetDB, saveDB, uid, type RawOrder } from './db'

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message) }
}

const bad = (msg: string, code = 'validation_error') => new ApiError(400, msg, code)
const notFound = (what: string) => new ApiError(404, `${what} not found`, 'not_found')
const origin = () => (typeof window !== 'undefined' ? window.location.origin : '')

// ---------------------------------------------------------------- helpers
const liveLeads = () => getDB().leads.filter((l) => !l.deleted)
const paidFor = (orderId: string) =>
  getDB().payments.filter((p) => p.order_id === orderId && p.status === 'paid').reduce((s, p) => s + p.amount, 0)
const expensesFor = (orderId: string) => getDB().expenses.filter((e) => e.order_id === orderId)

function hydrate(o: RawOrder): Order {
  const collected = paidFor(o.id)
  const exps = expensesFor(o.id)
  const expenses_total = exps.reduce((s, e) => s + e.amount, 0)
  const { notes: _n, ...rest } = o
  return {
    ...rest,
    collected,
    due: o.status === 'cancelled' ? 0 : Math.max(0, o.total_amount - collected),
    expenses_total,
    net_profit: exps.length ? o.total_amount - expenses_total : null,
  }
}

export const orderIsOverdue = (o: Pick<Order, 'next_payment_date' | 'due' | 'status'>) =>
  !!o.next_payment_date && o.due > 0 && o.status !== 'cancelled' && o.status !== 'completed' && daysFromToday(o.next_payment_date) < 0

function log(entity_type: EventLog['entity_type'], entity_id: string, action: string, details: EventLog['details'] = null) {
  getDB().events.push({ id: nextSeq('evt'), entity_type, entity_id, action, details, created_at: nowISO() })
}

function recomputeOrderStatus(o: RawOrder) {
  if (o.status === 'cancelled' || o.status === 'completed') return
  const collected = paidFor(o.id)
  const prev = o.status
  if (collected >= o.total_amount) o.status = 'paid'
  else if (collected > 0) o.status = 'partly_paid'
  else if (o.status === 'paid' || o.status === 'partly_paid') o.status = 'advance_pending'
  if (prev !== o.status) log('order', o.id, 'status_changed', { from: prev, to: o.status })
  o.updated_at = nowISO()
}

const matchSearch = (hay: (string | null | undefined)[], q: string) => {
  const s = q.trim().toLowerCase()
  if (!s) return true
  const digits = s.replace(/\D/g, '')
  return hay.some((h) => {
    if (!h) return false
    const t = h.toLowerCase()
    return t.includes(s) || (digits.length >= 3 && t.replace(/\D/g, '').includes(digits))
  })
}

const discountAmount = (subtotal: number, type: string | null, value: number | null) =>
  !type || !value ? 0 : type === 'flat' ? Math.min(value, subtotal) : Math.round((subtotal * value) / 10000)

const clientId = (phone: string) => `client-${phone}`

function buildClients(): Client[] {
  const db = getDB()
  const byPhone = new Map<string, { leads: Lead[]; orders: Order[] }>()
  for (const l of liveLeads()) {
    const e = byPhone.get(l.phone) ?? { leads: [], orders: [] }
    e.leads.push(l)
    byPhone.set(l.phone, e)
  }
  for (const o of db.orders) {
    const e = byPhone.get(o.client_phone) ?? { leads: [], orders: [] }
    e.orders.push(hydrate(o))
    byPhone.set(o.client_phone, e)
  }
  return [...byPhone.entries()].map(([phone, { leads, orders }]) => {
    const meta = db.clientMeta[phone] ?? {}
    const newest = [...leads].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    const live = orders.filter((o) => o.status !== 'cancelled')
    const stamps = [...leads.map((l) => l.updated_at), ...orders.map((o) => o.updated_at)]
    return {
      id: clientId(phone),
      name: meta.name ?? newest?.name ?? orders[0]?.client_name ?? phone,
      phone,
      address: meta.address ?? null,
      leads_count: leads.length,
      orders_count: orders.length,
      total_business: live.reduce((s, o) => s + o.total_amount, 0),
      outstanding_due: live.reduce((s, o) => s + o.due, 0),
      last_activity_at: stamps.sort().at(-1) ?? nowISO(),
    }
  })
}

// ---------------------------------------------------------------- route table
type Ctx = { params: Record<string, string>; query: URLSearchParams; body: any }
type Route = { method: string; re: RegExp; keys: string[]; fn: (c: Ctx) => unknown | Promise<unknown>; status?: number }
const routes: Route[] = []
function route(method: string, path: string, fn: Route['fn'], status = 200) {
  const keys: string[] = []
  const re = new RegExp('^' + path.replace(/:([a-z_]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$')
  routes.push({ method, re, keys, fn, status })
}

// ---- Auth
route('POST', '/auth/login', ({ body }) => {
  if (!body?.email || !body?.password) throw bad('Email and password are required')
  const db = getDB(); db.vendor.is_guest = String(body.email).trim().toLowerCase() === 'raju@rajuac.in'
  return { token: 'mock.jwt.token', vendor: db.vendor }
})
route('POST', '/auth/signup', ({ body }) => {
  const { email, password, business_name, phone } = body ?? {}
  if (!email || !password || !business_name) throw bad('Email, password and business name are required')
  const db = getDB()
  db.vendor.email = email
  db.vendor.is_guest = false
  db.vendor.business_name = business_name
  const p = normalizePhone(phone ?? '')
  if (p) db.vendor.phone = p
  db.vendor.slug = business_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || db.vendor.slug
  saveDB()
  return { token: 'mock.jwt.token', vendor: db.vendor }
}, 201)
route('POST', '/auth/guest', () => { const db = getDB(); db.vendor.is_guest = true; return { token: 'mock.jwt.token', vendor: db.vendor } })
route('GET', '/auth/me', () => ({ vendor: getDB().vendor }))
route('PATCH', '/auth/me', ({ body }) => {
  const db = getDB()
  const allowed: (keyof Vendor)[] = ['business_name', 'phone', 'brand_color', 'welcome_message', 'services', 'logo_url', 'email']
  for (const k of allowed) if (body && k in body) (db.vendor as any)[k] = body[k]
  if (body?.phone) db.vendor.phone = normalizePhone(body.phone) ?? db.vendor.phone
  saveDB()
  return { vendor: db.vendor }
})

// ---- Leads
route('GET', '/leads', ({ query }) => {
  const status = query.get('status')
  const search = query.get('search') ?? ''
  const page = Number(query.get('page') ?? 1)
  const limit = Number(query.get('limit') ?? 200)
  let items = liveLeads().filter((l) => (status ? l.status === status : true))
  items = items.filter((l) => matchSearch([l.name, l.phone, l.service], search))
  items.sort((a, b) => b.created_at.localeCompare(a.created_at))
  return { leads: items.slice((page - 1) * limit, page * limit), total: items.length, page }
})
route('POST', '/leads', ({ body }) => {
  const { name, phone, service, event_date, notes, status } = body ?? {}
  if (!name || String(name).trim().length < 2) throw bad('Name must be at least 2 characters')
  const p = normalizePhone(phone ?? '')
  if (!p) throw bad('Enter a valid 10-digit phone number')
  if (status !== 'draft' && !service) throw bad('Service is required')
  if (event_date && event_date < todayISO()) throw bad('Event date must be today or later')
  if (notes && notes.length > 500) throw bad('Notes can be at most 500 characters')
  const now = nowISO()
  const lead: Lead = {
    id: uid(), name: String(name).trim(), phone: p, service: service ?? null, status: status === 'draft' ? 'draft' : 'new', source: 'manual',
    event_date: event_date || null, notes: notes || null, quote_amount: null, quote_id: null, created_at: now, updated_at: now, follow_up_date: null,
    utm_source: null, utm_medium: null, utm_campaign: null, order_id: null,
  }
  getDB().leads.push(lead)
  log('lead', lead.id, 'created', { source: 'manual' })
  saveDB()
  return lead
}, 201)
route('GET', '/leads/:id', ({ params }) => {
  const db = getDB()
  const l = liveLeads().find((x) => x.id === params.id)
  if (!l) throw notFound('Lead')
  const detail: LeadDetailData = {
    ...l,
    quotes: db.quotes.filter((q) => q.lead_id === l.id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    events: db.events.filter((e) => e.entity_type === 'lead' && e.entity_id === l.id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
  return detail
})
route('PATCH', '/leads/:id', ({ params, body }) => {
  const l = liveLeads().find((x) => x.id === params.id)
  if (!l) throw notFound('Lead')
  const prev = l.status
  if (body.name !== undefined) {
    if (String(body.name).trim().length < 2) throw bad('Name must be at least 2 characters')
    l.name = String(body.name).trim()
  }
  if (body.phone !== undefined) {
    const p = normalizePhone(body.phone)
    if (!p) throw bad('Enter a valid 10-digit phone number')
    l.phone = p
  }
  for (const k of ['service', 'event_date', 'notes', 'follow_up_date'] as const) if (body[k] !== undefined) (l as any)[k] = body[k] || null
  if (body.status !== undefined) l.status = body.status as LeadStatus
  l.updated_at = nowISO()
  if (prev !== l.status) log('lead', l.id, 'status_changed', { from: prev, to: l.status })
  else log('lead', l.id, 'updated')
  saveDB()
  return l
})
route('DELETE', '/leads/:id', ({ params }) => {
  const l = getDB().leads.find((x) => x.id === params.id)
  if (!l) throw notFound('Lead')
  l.deleted = true
  saveDB()
  return { ok: true }
})
route('POST', '/leads/:id/quotes', ({ params, body }) => {
  const db = getDB()
  const l = liveLeads().find((x) => x.id === params.id)
  if (!l) throw notFound('Lead')
  const raw: { name: string; qty: number; rate: number }[] = body?.items ?? []
  if (!raw.length) throw bad('Add at least one item to the quote')
  const items = raw.map((i) => ({ name: String(i.name || 'Custom item'), qty: Math.max(1, Number(i.qty) || 1), rate: Math.max(0, Math.round(Number(i.rate) || 0)), amount: 0 }))
  items.forEach((i) => (i.amount = i.qty * i.rate))
  const subtotal = items.reduce((s, i) => s + i.amount, 0)
  const d: QuoteDiscount = body?.discount && body.discount.value > 0 ? body.discount : null
  const total = subtotal - discountAmount(subtotal, d?.type ?? null, d?.value ?? null)
  const q: Quote = {
    id: uid(), lead_id: l.id, token: newToken('q'), items, subtotal,
    discount_type: d?.type ?? null, discount_value: d?.value ?? null, total_amount: total, notes: body?.notes || null,
    status: 'draft', number: `Q-${++db.counters.quote}`, created_at: nowISO(),
  }
  db.quotes.push(q)
  l.quote_id = q.id
  l.quote_amount = total
  if (l.status === 'new' || l.status === 'follow_up' || l.status === 'draft') {
    log('lead', l.id, 'status_changed', { from: l.status, to: 'quoted' })
    l.status = 'quoted'
  }
  l.updated_at = nowISO()
  log('lead', l.id, 'quoted', { amount: total, quote_id: q.id })
  saveDB()
  return { quote_id: q.id, token: q.token, total_amount: total, public_url: `${origin()}/q/${q.token}`, items }
}, 201)

function convertLead(leadId: string): Order {
  const db = getDB()
  const l = liveLeads().find((x) => x.id === leadId)
  if (!l) throw notFound('Lead')
  if (l.order_id) return hydrate(db.orders.find((o) => o.id === l.order_id)!)
  const q = db.quotes.filter((x) => x.lead_id === l.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  if (!q) throw bad('Create a quote before converting this lead', 'no_quote')
  const now = nowISO()
  const o: RawOrder = {
    id: uid(), order_number: ++db.counters.order, token: newToken('o'), lead_id: l.id, quote_id: q.id,
    client_name: l.name, client_phone: l.phone, service: l.service, status: 'new', total_amount: q.total_amount,
    next_payment_date: toDateOnly(addDays(new Date(), 2)), event_date: l.event_date, notes: null, created_at: now, updated_at: now,
  }
  db.orders.push(o)
  q.status = 'accepted'
  l.status = 'converted'
  l.order_id = o.id
  l.updated_at = now
  log('lead', l.id, 'converted', { order_id: o.id })
  log('order', o.id, 'created', { total: o.total_amount, lead_id: l.id })
  return hydrate(o)
}
route('POST', '/leads/:id/convert', ({ params }) => {
  const order = convertLead(params.id)
  saveDB()
  return { order_id: order.id, ...order }
}, 201)

// ---- Quotes
route('GET', '/quotes/:id', ({ params }) => {
  const db = getDB()
  const q = db.quotes.find((x) => x.id === params.id)
  if (!q) throw notFound('Quote')
  return { ...q, lead: db.leads.find((l) => l.id === q.lead_id), vendor: db.vendor }
})

// ---- Orders
route('GET', '/orders', ({ query }) => {
  const status = query.get('status')
  const search = query.get('search') ?? ''
  const page = Number(query.get('page') ?? 1)
  const limit = Number(query.get('limit') ?? 200)
  const all = getDB().orders.map(hydrate)
  const live = all.filter((o) => o.status !== 'cancelled')
  const summary = {
    booked_value: live.reduce((s, o) => s + o.total_amount, 0),
    collected: live.reduce((s, o) => s + o.collected, 0),
    due: live.filter((o) => !orderIsOverdue(o)).reduce((s, o) => s + o.due, 0),
    overdue: live.filter(orderIsOverdue).reduce((s, o) => s + o.due, 0),
  }
  let items = all.filter((o) => {
    if (!status) return true
    if (status === 'overdue') return orderIsOverdue(o)
    return o.status === status
  })
  items = items.filter((o) => matchSearch([o.client_name, o.client_phone, o.service, String(o.order_number)], search))
  items.sort((a, b) => b.created_at.localeCompare(a.created_at))
  const res: OrdersResponse = { orders: items.slice((page - 1) * limit, page * limit), total: items.length, page, summary }
  return res
})
route('GET', '/orders/:id', ({ params }) => {
  const db = getDB()
  const raw = db.orders.find((o) => o.id === params.id)
  if (!raw) throw notFound('Order')
  const q = db.quotes.find((x) => x.id === raw.quote_id)
  const detail: OrderDetailData = {
    ...hydrate(raw),
    notes: raw.notes,
    items: q?.items ?? [],
    subtotal: q?.subtotal ?? raw.total_amount,
    discount_type: q?.discount_type ?? null,
    discount_value: q?.discount_value ?? null,
    payments: db.payments.filter((p) => p.order_id === raw.id).sort((a, b) => b.date.localeCompare(a.date)),
    expenses: expensesFor(raw.id).sort((a, b) => b.date.localeCompare(a.date)),
    events: db.events
      .filter((e) => (e.entity_type === 'order' && e.entity_id === raw.id) || (raw.lead_id && e.entity_type === 'lead' && e.entity_id === raw.lead_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
  return detail
})
route('PATCH', '/orders/:id', ({ params, body }) => {
  const db = getDB()
  const o = db.orders.find((x) => x.id === params.id)
  if (!o) throw notFound('Order')
  const prev = o.status
  if (body.status !== undefined) o.status = body.status
  if (body.next_payment_date !== undefined) o.next_payment_date = body.next_payment_date || null
  if (body.notes !== undefined) o.notes = body.notes || null
  if (o.status === 'cancelled' && prev !== 'cancelled') {
    // cancel any live Pine Labs links so the customer can't pay a cancelled order
    db.payments.filter((p) => p.order_id === o.id && p.status === 'pending').forEach((p) => (p.status = 'failed'))
  }
  o.updated_at = nowISO()
  if (prev !== o.status) log('order', o.id, 'status_changed', { from: prev, to: o.status })
  saveDB()
  return hydrate(o)
})
route('POST', '/orders/:id/payments', ({ params, body }) => {
  const db = getDB()
  const o = db.orders.find((x) => x.id === params.id)
  if (!o) throw notFound('Order')
  const amount = Math.round(Number(body?.amount))
  if (!amount || amount <= 0) throw bad('Enter an amount greater than zero')
  if (!['upi', 'cash', 'card', 'bank_transfer'].includes(body?.method)) throw bad('Choose a payment method')
  const when = body?.date ? new Date(body.date + 'T12:00:00').toISOString() : nowISO()
  const p: Payment = {
    id: uid(), order_id: o.id, amount, method: body.method, status: 'paid', pine_link_id: null, pine_link_url: null,
    reference: null, notes: body?.notes ?? null, date: when, created_at: nowISO(),
  }
  db.payments.push(p)
  log('payment', p.id, 'paid', { order_id: o.id, amount, method: p.method })
  log('order', o.id, 'payment_received', { amount, method: p.method })
  recomputeOrderStatus(o)
  saveDB()
  return { payment_id: p.id, ...p }
}, 201)
route('POST', '/orders/:id/payment-link', ({ params, body }) => {
  const db = getDB()
  const raw = db.orders.find((x) => x.id === params.id)
  if (!raw) throw notFound('Order')
  const order = hydrate(raw)
  const amount = body?.amount ? Math.round(Number(body.amount)) : order.due
  if (amount <= 0) throw bad('Nothing is due on this order')
  const id = `plink_${newToken()}`
  const url = `https://pay.tapli.app/pl/${id.slice(6)}`
  const p: Payment = {
    id: uid(), order_id: raw.id, amount, method: 'pine_labs', status: 'pending', pine_link_id: id, pine_link_url: url,
    reference: null, notes: body?.description ?? null, date: nowISO(), created_at: nowISO(),
  }
  db.payments.push(p)
  log('order', raw.id, 'payment_link_sent', { amount })
  saveDB()
  const res: PaymentLinkResponse = { link_id: id, link_url: url, short_url: url, amount, expires_at: new Date(Date.now() + 48 * 3_600_000).toISOString() }
  return res
}, 201)
route('POST', '/orders/:id/expenses', ({ params, body }) => {
  const db = getDB()
  const o = db.orders.find((x) => x.id === params.id)
  if (!o) throw notFound('Order')
  if (!body?.description?.trim()) throw bad('Describe the expense')
  const amount = Math.round(Number(body?.amount))
  if (!amount || amount <= 0) throw bad('Enter an amount greater than zero')
  const e: Expense = { id: uid(), order_id: o.id, description: body.description.trim(), amount, date: body.date || todayISO() }
  db.expenses.push(e)
  log('order', o.id, 'expense_added', { description: e.description, amount })
  o.updated_at = nowISO()
  saveDB()
  return { expense_id: e.id, ...e }
}, 201)

// ---- Clients
route('GET', '/clients', ({ query }) => {
  const search = query.get('search') ?? ''
  const sort = query.get('sort') ?? 'recent'
  const page = Number(query.get('page') ?? 1)
  const limit = Number(query.get('limit') ?? 200)
  let items = buildClients().filter((c) => matchSearch([c.name, c.phone, c.address], search))
  items.sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name)
    : sort === 'business' ? b.total_business - a.total_business
    : b.last_activity_at.localeCompare(a.last_activity_at))
  return { clients: items.slice((page - 1) * limit, page * limit), total: items.length, page }
})
route('GET', '/clients/:id', ({ params }) => {
  const c = buildClients().find((x) => x.id === params.id)
  if (!c) throw notFound('Client')
  const db = getDB()
  const detail: ClientDetailData = {
    ...c,
    leads: liveLeads().filter((l) => l.phone === c.phone).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    orders: db.orders.filter((o) => o.client_phone === c.phone).map(hydrate).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    notes: db.clientMeta[c.phone]?.notes ?? null,
  }
  return detail
})
route('PATCH', '/clients/:id', ({ params, body }) => {
  const db = getDB()
  const c = buildClients().find((x) => x.id === params.id)
  if (!c) throw notFound('Client')
  const meta = (db.clientMeta[c.phone] ??= {})
  if (body.name !== undefined) meta.name = body.name
  if (body.address !== undefined) meta.address = body.address || null
  if (body.notes !== undefined) meta.notes = body.notes || null
  if (body.phone !== undefined) {
    const p = normalizePhone(body.phone)
    if (!p) throw bad('Enter a valid 10-digit phone number')
    if (p !== c.phone) {
      liveLeads().filter((l) => l.phone === c.phone).forEach((l) => (l.phone = p))
      db.orders.filter((o) => o.client_phone === c.phone).forEach((o) => (o.client_phone = p))
      db.clientMeta[p] = meta
      delete db.clientMeta[c.phone]
    }
  }
  saveDB()
  return buildClients().find((x) => x.phone === (normalizePhone(body.phone ?? '') ?? c.phone))
})

// ---- Dashboard
route('GET', '/stats', () => {
  const orders = getDB().orders.map(hydrate).filter((o) => o.status !== 'cancelled')
  const today = todayISO()
  const stats: Stats = {
    open_leads: liveLeads().filter((l) => l.status !== 'lost' && l.status !== 'converted').length,
    booked_value: orders.reduce((s, o) => s + o.total_amount, 0),
    collected: orders.reduce((s, o) => s + o.collected, 0),
    due: orders.reduce((s, o) => s + o.due, 0),
    overdue: orders.filter(orderIsOverdue).reduce((s, o) => s + o.due, 0),
    today_followups: liveLeads().filter((l) => l.follow_up_date === today && l.status === 'follow_up').length,
    today_payments_due: orders.filter((o) => o.next_payment_date === today && o.due > 0).length,
    today_new_leads: liveLeads().filter((l) => l.created_at.slice(0, 10) === today || toDateOnly(new Date(l.created_at)) === today).length,
  }
  return stats
})
route('GET', '/tasks/today', () => {
  const today = todayISO()
  const tasks: Task[] = []
  for (const l of liveLeads().filter((l) => l.follow_up_date === today && l.status === 'follow_up'))
    tasks.push({ type: 'followup', title: `Follow up with ${l.name}`, subtitle: l.service ?? 'Enquiry', entity_type: 'lead', entity_id: l.id, time: null, name: l.name, service: l.service })
  for (const o of getDB().orders.map(hydrate).filter((o) => o.next_payment_date === today && o.due > 0 && o.status !== 'cancelled'))
    tasks.push({ type: 'payment_due', title: `Collect payment from ${o.client_name}`, subtitle: `Order #${o.order_number} · ${o.service ?? ''}`, entity_type: 'order', entity_id: o.id, time: null, name: o.client_name, service: o.service, order_number: o.order_number })
  for (const l of liveLeads().filter((l) => toDateOnly(new Date(l.created_at)) === today).sort((a, b) => b.created_at.localeCompare(a.created_at)))
    tasks.push({ type: 'new_lead', title: `New lead: ${l.name}`, subtitle: l.service ?? 'Enquiry', entity_type: 'lead', entity_id: l.id, time: l.created_at, name: l.name, service: l.service })
  return { tasks }
})

// ---- Lead machine & ad links
const sourceKey = (l: Lead) => l.source
const isWebSource = (s: string) => s === 'booknow' || s.startsWith('ad:')

function sourceStats(): Map<string, { leads: number; quoted: number; converted: number; value: number }> {
  const db = getDB()
  const m = new Map<string, { leads: number; quoted: number; converted: number; value: number }>()
  for (const [k, b] of Object.entries(db.baseline)) m.set(k, { ...b })
  for (const l of liveLeads()) {
    const e = m.get(sourceKey(l)) ?? { leads: 0, quoted: 0, converted: 0, value: 0 }
    e.leads++
    if (l.quote_id) e.quoted++
    if (l.status === 'converted') {
      e.converted++
      const o = db.orders.find((x) => x.id === l.order_id)
      if (o && o.status !== 'cancelled') e.value += o.total_amount
    }
    m.set(sourceKey(l), e)
  }
  return m
}

route('GET', '/lead-machine/stats', () => {
  const db = getDB()
  const m = sourceStats()
  const web = [...m.entries()].filter(([k]) => isWebSource(k))
  const sum = (f: (v: { leads: number; quoted: number; converted: number }) => number) => web.reduce((s, [, v]) => s + f(v), 0)
  const order = ['booknow', 'ai_call', 'manual']
  const by_source = [...m.entries()]
    .map(([source, v]) => ({ source, ...v }))
    .filter((s) => s.leads > 0)
    .sort((a, b) => {
      const ia = order.indexOf(a.source), ib = order.indexOf(b.source)
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      return b.leads - a.leads
    })
  const res: LeadMachineStats = {
    funnel: {
      opened: db.funnel.opened,
      started: db.funnel.started,
      submitted: sum((v) => v.leads),
      quoted: sum((v) => v.quoted),
      converted: sum((v) => v.converted),
    },
    by_source,
  }
  return res
})
const CHANNELS = ['instagram', 'facebook', 'whatsapp', 'google', 'website', 'qr']
const VOICE_DEFAULTS: VoiceSettings = {
  enabled: true, mode: 'missed', only_unknown: true, skip_not_interested: true, mobile_only: true, working_hours_only: true, hours_from: 9, hours_to: 19,
  no_night: true, skip_sundays: false, wait_minutes: 5, retries: 1, once_a_day: true, daily_limit: 25, auto_add_customer: true, language: 'auto',
}
const voiceOptions = { wait_minutes: [0, 5, 15, 30], retries: [0, 1, 2], daily_limit: [10, 25, 50, 100] }
const voiceSettings = (): VoiceSettings => ({ ...VOICE_DEFAULTS, ...((getDB().vendor.settings as { auto_voice?: Partial<VoiceSettings> }).auto_voice ?? {}) })
route('GET', '/voice/settings', () => ({ settings: voiceSettings(), options: voiceOptions }))
route('PUT', '/voice/settings', ({ body }) => {
  const db = getDB()
  const next = { ...voiceSettings(), ...(body ?? {}) }
  db.vendor.settings = { ...db.vendor.settings, auto_voice: next }
  saveDB()
  return { settings: next, options: voiceOptions }
})
// calls made by the "Simulate a missed call" card: kept so the call log still shows them after a reload
const SIM_KEY = 'tapli.simcalls'
const simCalls = (): VoiceCall[] => { try { return JSON.parse(localStorage.getItem(SIM_KEY) ?? '[]') as VoiceCall[] } catch { return [] } }
route('POST', '/voice/simulated', ({ body }) => {
  const name = String(body?.name ?? '').trim()
  const phone = normalizePhone(String(body?.phone ?? ''))
  if (name.length < 2) throw bad('Name must be at least 2 characters')
  if (!phone) throw bad('Enter a valid 10-digit phone number')
  const now = nowISO()
  const service = body?.service ? String(body.service).slice(0, 120) : null
  const lead: Lead = {
    id: uid(), name, phone, service, status: 'new', source: 'ai_call', event_date: null, notes: body?.notes ? String(body.notes).slice(0, 500) : null,
    quote_amount: null, quote_id: null, created_at: now, updated_at: now, follow_up_date: null, utm_source: null, utm_medium: null, utm_campaign: null, order_id: null,
  }
  getDB().leads.push(lead)
  log('lead', lead.id, 'created', { source: 'ai_call' })
  saveDB()
  const call: VoiceCall = { id: `sim-${lead.id}`, created_at: now, result: 'customer_added', outcome: 'picked_up', name, service, date: null, customer_added: true, seconds: Number(body?.seconds) || 45 }
  try { localStorage.setItem(SIM_KEY, JSON.stringify([call, ...simCalls()].slice(0, 20))) } catch { /* private mode: the customer is still added */ }
  return lead
}, 201)
route('GET', '/voice/stats', () => {
  const plan = { price: 19900, minutes: 20, currency: 'INR' }
  if (!getDB().vendor.is_guest) return { guest: false, plan } as VoiceStats
  // every kind of ending, newest first (the real API builds the same list from the call history)
  const kinds: [VoiceCall['result'], VoiceCall['outcome'], string | null, string | null][] = [
    ['customer_added', 'picked_up', 'Sanjay Verma', 'Annual Maintenance Contract'], ['wrong_number', 'picked_up', null, null], ['other_service', 'picked_up', null, 'Plumbing'],
    ['no_answer', 'no_answer', null, null], ['customer_added', 'picked_up', 'Divya Shah', 'AC General Service (Split)'], ['declined', 'declined', null, null],
    ['other_date', 'picked_up', null, 'Gas Refill R32'], ['skipped_known', 'skipped', null, null], ['not_needed', 'picked_up', null, null], ['asked_after', 'picked_up', null, null],
    ['voicemail', 'no_answer', null, null], ['other_language', 'picked_up', null, null], ['skipped_hours', 'skipped', null, null], ['hung_up', 'picked_up', null, null],
  ]
  const log: VoiceCall[] = kinds.map(([result, outcome, name, service], i) => ({
    id: `call-${i}`, created_at: new Date(Date.now() - i * 7_200_000).toISOString(), result, outcome, name, service,
    date: result === 'other_date' ? new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10) : null,
    customer_added: result === 'customer_added', seconds: outcome === 'picked_up' ? (result === 'hung_up' ? 12 : 60 + i * 9) : 0,
  }))
  log.unshift(...simCalls())
  const made = log.filter((c) => c.outcome !== 'skipped')
  return { guest: true, plan, called: made.length, picked_up: made.filter((c) => c.outcome === 'picked_up').length, customers_added: log.filter((c) => c.customer_added).length, minutes: Math.round(made.reduce((s, c) => s + c.seconds, 0) / 60), log } as VoiceStats
})
route('GET', '/ad-links', () => {
  const v = getDB().vendor
  const m = sourceStats()
  const base_url = `${origin()}/b/${v.slug}`
  const res: AdLinksResponse = {
    vendor_slug: v.slug,
    base_url,
    channels: CHANNELS.map((utm) => {
      const s = m.get(`ad:${utm}`) ?? { leads: 0, converted: 0, value: 0 }
      return { channel: utm, utm_source: utm, full_url: `${base_url}?utm_source=${utm}`, leads_count: s.leads, converted_count: s.converted, revenue: s.value }
    }),
  }
  return res
})

// ---- Expenses
route('GET', '/expenses', ({ query }) => {
  const orderId = query.get('order_id')
  const orders = getDB().orders.map(hydrate).filter((o) => o.status !== 'cancelled' && (!orderId || o.id === orderId))
  const by_order = orders
    .sort((a, b) => b.order_number - a.order_number)
    .map((o) => ({
      order_id: o.id, order_number: o.order_number, order_date: toDateOnly(new Date(o.created_at)), client_name: o.client_name, service: o.service,
      revenue: o.total_amount, expenses_total: o.expenses_total, profit: o.total_amount - o.expenses_total,
      margin_pct: o.total_amount ? Math.round(((o.total_amount - o.expenses_total) / o.total_amount) * 1000) / 10 : 0,
      expenses: expensesFor(o.id).sort((a, b) => b.date.localeCompare(a.date)),
    }))
  const total_revenue = by_order.reduce((s, o) => s + o.revenue, 0)
  const total_expenses = by_order.reduce((s, o) => s + o.expenses_total, 0)
  const res: ExpensesResponse = {
    summary: {
      total_revenue, total_expenses, net_profit: total_revenue - total_expenses,
      margin_pct: total_revenue ? Math.round(((total_revenue - total_expenses) / total_revenue) * 1000) / 10 : 0,
    },
    by_order,
  }
  return res
})

// ---- Public (no auth)
route('GET', '/public/vendor/:slug', ({ params }) => {
  const v = getDB().vendor
  if (v.slug !== params.slug) throw notFound('Vendor')
  const res: PublicVendor = { business_name: v.business_name, logo_url: v.logo_url, brand_color: v.brand_color, welcome_message: v.welcome_message, services: v.services.map((s) => s.name), phone: v.phone }
  return res
})
route('POST', '/public/enquiry/:slug', ({ params, query, body }) => {
  const db = getDB()
  if (db.vendor.slug !== params.slug) throw notFound('Vendor')
  if (!body?.name || String(body.name).trim().length < 2) throw bad('Please enter your name')
  const p = normalizePhone(body.phone ?? '')
  if (!p) throw bad('Enter a valid 10-digit WhatsApp number')
  if (!body.service) throw bad('Please choose a service')
  const utm = query.get('utm_source')
  const now = nowISO()
  const lead: Lead = {
    id: uid(), name: String(body.name).trim(), phone: p, service: body.service, status: 'new', source: utm ? `ad:${utm}` : 'booknow',
    event_date: body.preferred_date || null, notes: body.details || null, quote_amount: null, quote_id: null, created_at: now, updated_at: now,
    follow_up_date: null, utm_source: utm, utm_medium: query.get('utm_medium'), utm_campaign: query.get('utm_campaign'), order_id: null,
  }
  db.leads.push(lead)
  log('lead', lead.id, 'created', { source: lead.source })
  saveDB()
  return { message: 'Enquiry received' }
}, 201)
route('POST', '/lead-machine/track', ({ body }) => {
  const db = getDB()
  if (body?.event === 'page_open') db.funnel.opened++
  if (body?.event === 'form_start') db.funnel.started++
  saveDB()
  return null
}, 204)

function publicVendorBlock() {
  const v = getDB().vendor
  return { business_name: v.business_name, phone: v.phone, logo_url: v.logo_url, brand_color: v.brand_color }
}
route('GET', '/public/quote/:token', ({ params }) => {
  const db = getDB()
  const q = db.quotes.find((x) => x.token === params.token)
  if (!q) throw notFound('Quote')
  const l = db.leads.find((x) => x.id === q.lead_id)!
  const amt = discountAmount(q.subtotal, q.discount_type, q.discount_value)
  const res: PublicQuoteResponse = {
    vendor: publicVendorBlock(),
    quote: {
      number: q.number, date: q.created_at, items: q.items, subtotal: q.subtotal,
      discount: q.discount_type ? { type: q.discount_type, value: q.discount_value ?? 0, amount: amt } : null,
      total: q.total_amount, notes: q.notes, status: q.status,
    },
    client: { name: l.name, phone: l.phone },
    payment_link_url: db.vendor.settings.pine_labs_enabled ? `https://pay.tapli.app/pl/${q.token}` : null,
  }
  return res
})
route('GET', '/public/order/:token', ({ params }) => {
  const db = getDB()
  const raw = db.orders.find((x) => x.token === params.token)
  if (!raw) throw notFound('Order')
  const o = hydrate(raw)
  const q = db.quotes.find((x) => x.id === raw.quote_id)
  const payments = db.payments.filter((p) => p.order_id === raw.id).sort((a, b) => a.date.localeCompare(b.date))
  const pending = payments.filter((p) => p.status === 'pending').at(-1)
  const res: PublicOrderResponse = {
    vendor: publicVendorBlock(),
    order: {
      number: raw.order_number, date: raw.created_at, items: q?.items ?? [], subtotal: q?.subtotal ?? raw.total_amount,
      discount: q?.discount_type ? { type: q.discount_type, value: q.discount_value ?? 0, amount: discountAmount(q.subtotal, q.discount_type, q.discount_value) } : null,
      total: raw.total_amount, status: raw.status,
    },
    client: { name: raw.client_name, phone: raw.client_phone },
    payments: payments.map((p) => ({ date: p.date, amount: p.amount, method: p.method, status: p.status })),
    balance_due: o.due,
    payment_link_url: o.due > 0 ? pending?.pine_link_url ?? `https://pay.tapli.app/pl/${raw.token}` : null,
  }
  return res
})

// ---- Mock-only endpoints (stand-ins for Pine Labs hosted checkout + webhook). NOT in the PRD.
route('POST', '/mock/public/quote/:token/accept', ({ params }) => {
  const db = getDB()
  const q = db.quotes.find((x) => x.token === params.token)
  if (!q) throw notFound('Quote')
  const l = db.leads.find((x) => x.id === q.lead_id)!
  const order = convertLead(l.id)
  const raw = db.orders.find((o) => o.id === order.id)!
  let pending = db.payments.find((p) => p.order_id === raw.id && p.status === 'pending')
  if (!pending && order.due > 0) {
    const advance = Math.min(order.due, Math.round((order.total_amount * 0.3) / 100) * 100)
    const id = `plink_${newToken()}`
    pending = {
      id: uid(), order_id: raw.id, amount: advance, method: 'pine_labs', status: 'pending', pine_link_id: id,
      pine_link_url: `https://pay.tapli.app/pl/${id.slice(6)}`, reference: null, date: nowISO(), created_at: nowISO(),
    }
    db.payments.push(pending)
  }
  raw.status = raw.status === 'new' ? 'advance_pending' : raw.status
  saveDB()
  return { order_token: raw.token, amount: pending?.amount ?? 0, total: order.total_amount }
}, 201)
route('POST', '/mock/public/order/:token/pay', ({ params, body }) => {
  const db = getDB()
  const raw = db.orders.find((x) => x.token === params.token)
  if (!raw) throw notFound('Order')
  const pending = db.payments.filter((p) => p.order_id === raw.id && p.status === 'pending').at(-1)
  const due = hydrate(raw).due
  if (pending) {
    pending.status = 'paid'
    pending.reference = `PL${Math.floor(Math.random() * 9e9 + 1e9)}`
    pending.date = nowISO()
  } else {
    const amount = body?.amount ? Math.min(due, Math.round(body.amount)) : due
    db.payments.push({ id: uid(), order_id: raw.id, amount, method: 'pine_labs', status: 'paid', pine_link_id: null, pine_link_url: null, reference: `PL${Math.floor(Math.random() * 9e9 + 1e9)}`, date: nowISO(), created_at: nowISO() })
  }
  log('order', raw.id, 'payment_received', { method: 'pine_labs' })
  recomputeOrderStatus(raw)
  saveDB()
  return { ok: true }
}, 201)
route('POST', '/mock/payments/:id/settle', ({ params }) => {
  const db = getDB()
  const p = db.payments.find((x) => x.id === params.id)
  if (!p) throw notFound('Payment')
  p.status = 'paid'
  p.reference = `PL${Math.floor(Math.random() * 9e9 + 1e9)}`
  p.date = nowISO()
  log('payment', p.id, 'paid', { order_id: p.order_id, amount: p.amount, method: p.method })
  log('order', p.order_id, 'payment_received', { amount: p.amount, method: p.method })
  const o = db.orders.find((x) => x.id === p.order_id)!
  recomputeOrderStatus(o)
  saveDB()
  return { ok: true }
}, 201)
route('POST', '/mock/reset', () => {
  resetDB()
  return { ok: true }
})

// ---------------------------------------------------------------- dispatcher
export async function handleMock(method: string, rawPath: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  const [path, qs] = rawPath.split('?')
  const query = new URLSearchParams(qs ?? '')
  for (const r of routes) {
    if (r.method !== method) continue
    const m = r.re.exec(path)
    if (!m) continue
    const params: Record<string, string> = {}
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])))
    await new Promise((res) => setTimeout(res, 90))
    reloadDB() // another tab (e.g. a public page) may have written since our last call
    const data = await r.fn({ params, query, body })
    return { status: r.status ?? 200, data }
  }
  throw new ApiError(404, `No mock route for ${method} ${path}`, 'no_route')
}
