// Drizzle schema = PRD "Data Model", plus the few columns the existing frontend already depends on
// (marked "+" below). Money is integer paise. Phones are stored as 91XXXXXXXXXX.
import { sql } from 'drizzle-orm'
import {
  boolean, date, index, integer, jsonb, pgTable, real, serial, text, timestamp, unique, uuid,
} from 'drizzle-orm/pg-core'

const ts = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow()

export interface ServiceItem { name: string; default_rate: number }
export interface QuoteItemRow { name: string; qty: number; rate: number; amount: number }

export const vendors = pgTable('vendors', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  business_name: text('business_name').notNull(),
  phone: text('phone').notNull(),
  slug: text('slug').notNull().unique(),
  brand_color: text('brand_color').default('#2547E8'),
  logo_url: text('logo_url'),
  welcome_message: text('welcome_message'),
  services: jsonb('services').$type<ServiceItem[]>().notNull().default(sql`'[]'::jsonb`),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  created_at: ts('created_at'),
  updated_at: ts('updated_at'),
})

/** + Not in the PRD ER list, but "every unique phone becomes a client record" and clients carry address/notes. */
export const clients = pgTable('clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  address: text('address'),
  notes: text('notes'),
  // Old Customers: when to call again. Empty = 6 months after the last finished job (unless the reminder is off).
  call_again_date: date('call_again_date'),
  call_again_off: boolean('call_again_off').notNull().default(false),
  repeat_after_months: integer('repeat_after_months').notNull().default(6),
  created_at: ts('created_at'),
  updated_at: ts('updated_at'),
}, (t) => [unique('clients_vendor_phone_uq').on(t.vendor_id, t.phone)])

export const leads = pgTable('leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  service: text('service'),
  // new | follow_up | quoted | ready | lost | draft | converted(+)
  status: text('status').notNull().default('new'),
  // manual | booknow | ai_call | ad:{channel}
  source: text('source').notNull().default('manual'),
  event_date: date('event_date'),
  notes: text('notes'),
  follow_up_date: date('follow_up_date'),
  utm_source: text('utm_source'),
  utm_medium: text('utm_medium'),
  utm_campaign: text('utm_campaign'),
  call_id: text('call_id'),
  deleted_at: timestamp('deleted_at', { withTimezone: true }), // + soft delete
  created_at: ts('created_at'),
  updated_at: ts('updated_at'),
}, (t) => [index('leads_vendor_idx').on(t.vendor_id, t.status), index('leads_phone_idx').on(t.vendor_id, t.phone)])

export const quotes = pgTable('quotes', {
  id: uuid('id').primaryKey().defaultRandom(),
  lead_id: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  number: serial('number').notNull(), // + display number, rendered as Q-{number}
  items: jsonb('items').$type<QuoteItemRow[]>().notNull(),
  subtotal: integer('subtotal').notNull(),
  discount_type: text('discount_type'), // flat | percent
  discount_value: integer('discount_value'), // paise (flat) or basis points (percent)
  total_amount: integer('total_amount').notNull(),
  notes: text('notes'),
  status: text('status').default('draft'), // draft | sent | accepted | expired
  created_at: ts('created_at'),
}, (t) => [index('quotes_lead_idx').on(t.lead_id)])

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  lead_id: uuid('lead_id').references(() => leads.id),
  quote_id: uuid('quote_id').references(() => quotes.id),
  order_number: serial('order_number').notNull(),
  token: text('token').notNull().unique(), // + public invoice URL /o/:token
  client_name: text('client_name').notNull(),
  client_phone: text('client_phone').notNull(),
  service: text('service'),
  // new | advance_pending | partly_paid | paid | completed | cancelled
  status: text('status').notNull().default('new'),
  total_amount: integer('total_amount').notNull(),
  event_date: date('event_date'),
  next_payment_date: date('next_payment_date'),
  notes: text('notes'),
  created_at: ts('created_at'),
  updated_at: ts('updated_at'),
}, (t) => [index('orders_vendor_idx').on(t.vendor_id, t.status)])

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  order_id: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  method: text('method').notNull(), // upi | cash | card | bank_transfer | pine_labs
  status: text('status').notNull().default('pending'), // pending | paid | failed | refunded
  pine_link_id: text('pine_link_id'),
  pine_link_url: text('pine_link_url'),
  reference: text('reference'),
  notes: text('notes'), // +
  date: ts('date'),
  created_at: ts('created_at'),
}, (t) => [index('payments_order_idx').on(t.order_id), index('payments_pine_idx').on(t.pine_link_id)])

export const expenses = pgTable('expenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  order_id: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  amount: integer('amount').notNull(),
  date: date('date').notNull().default(sql`CURRENT_DATE`),
  created_at: ts('created_at'),
}, (t) => [index('expenses_order_idx').on(t.order_id)])

export const events = pgTable('events', {
  id: uuid('id').primaryKey().defaultRandom(),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  entity_type: text('entity_type').notNull(), // lead | order | payment
  entity_id: uuid('entity_id').notNull(),
  action: text('action').notNull(),
  details: jsonb('details').$type<Record<string, unknown> | null>(),
  created_at: ts('created_at'),
}, (t) => [index('events_entity_idx').on(t.entity_type, t.entity_id)])

export const calls = pgTable('calls', {
  id: uuid('id').primaryKey().defaultRandom(),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  lead_id: uuid('lead_id').references(() => leads.id),
  direction: text('direction').notNull(), // inbound | outbound
  from_number: text('from_number'),
  to_number: text('to_number'),
  elevenlabs_id: text('elevenlabs_id'),
  transcript: text('transcript'),
  extracted_data: jsonb('extracted_data').$type<Record<string, unknown> | null>(),
  duration_seconds: integer('duration_seconds'),
  status: text('status').default('pending'), // pending | completed | failed
  created_at: ts('created_at'),
})

export const page_events = pgTable('page_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  vendor_id: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
  event: text('event').notNull(), // page_open | form_start
  utm_source: text('utm_source'),
  referrer: text('referrer'),
  created_at: ts('created_at'),
}, (t) => [index('page_events_vendor_idx').on(t.vendor_id, t.event)])

// ---------------------------------------------------------------------------------------------- visitor analytics (super admin only)
// One row per visit. No names, phone numbers or IP addresses are stored; the IP is kept only as a salted hash.

export const analytics_sessions = pgTable('analytics_sessions', {
  id: uuid('id').primaryKey(),
  visitor_id: text('visitor_id').notNull(), // random id kept in the browser, so a returning visitor can be told apart
  started_at: ts('started_at'),
  last_seen_at: ts('last_seen_at'),
  ip_hash: text('ip_hash'),
  country: text('country'),
  region: text('region'), // state or province, worked out on the server from the address (approximate)
  city: text('city'), // nearest city, approximate
  lat: real('lat'), // rounded to 2 decimals (about a kilometre): enough for a map pin, not a street
  lon: real('lon'),
  user_agent: text('user_agent'),
  device_type: text('device_type').notNull().default('desktop'), // mobile | tablet | desktop | bot
  os: text('os'),
  os_version: text('os_version'),
  browser: text('browser'),
  browser_version: text('browser_version'),
  referrer: text('referrer'),
  referrer_host: text('referrer_host'),
  source: text('source').notNull().default('Direct'), // where they came from, in plain words: LinkedIn, WhatsApp, Google, Direct ...
  utm_source: text('utm_source'),
  utm_medium: text('utm_medium'),
  utm_campaign: text('utm_campaign'),
  entry_path: text('entry_path'),
  language: text('language'),
  screen_w: integer('screen_w'),
  screen_h: integer('screen_h'),
  viewport_w: integer('viewport_w'),
  timezone: text('timezone'),
  is_new_visitor: boolean('is_new_visitor').notNull().default(true),
  is_bot: boolean('is_bot').notNull().default(false),
  page_count: integer('page_count').notNull().default(0),
  event_count: integer('event_count').notNull().default(0),
  replay_bytes: integer('replay_bytes').notNull().default(0),
  account_kind: text('account_kind'), // guest | vendor | null (not signed in)
  level: text('level').notNull().default('pages'), // full = clicks and recording; pages = page names only
}, (t) => [index('analytics_sessions_started_idx').on(t.started_at), index('analytics_sessions_visitor_idx').on(t.visitor_id)])

export const analytics_events = pgTable('analytics_events', {
  id: serial('id').primaryKey(),
  session_id: uuid('session_id').notNull().references(() => analytics_sessions.id, { onDelete: 'cascade' }),
  at: ts('at'),
  type: text('type').notNull(), // pageview | click | submit | language | error | visibility | guest | signup | login | custom
  path: text('path'),
  label: text('label'),
  data: jsonb('data').$type<Record<string, unknown> | null>(),
}, (t) => [index('analytics_events_session_idx').on(t.session_id, t.at), index('analytics_events_type_idx').on(t.type, t.at)])

/** Screen recording chunks (rrweb), only for the landing page and the guest demo, which hold no real customer data. */
export const analytics_replay = pgTable('analytics_replay', {
  id: serial('id').primaryKey(),
  session_id: uuid('session_id').notNull().references(() => analytics_sessions.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull(),
  events: jsonb('events').$type<unknown[]>().notNull(),
  bytes: integer('bytes').notNull().default(0),
  created_at: ts('created_at'),
}, (t) => [unique('analytics_replay_seq_uq').on(t.session_id, t.seq)])

export const admin_audit = pgTable('admin_audit', {
  id: serial('id').primaryKey(),
  at: ts('at'),
  kind: text('kind').notNull(), // login_ok | login_fail | locked | not_configured
  ip_hash: text('ip_hash'),
  detail: text('detail'),
})

// Things worth watching for attacks: wrong sign-ins, sign-up bursts, requests turned away for coming too fast.
// Only a salted one-way code of the address is kept, never the address. Cleared after 90 days.
export const security_events = pgTable('security_events', {
  id: serial('id').primaryKey(),
  at: ts('at'),
  kind: text('kind').notNull(), // login_fail | signup | rate_limited | reset_request
  ip_hash: text('ip_hash'),
  detail: text('detail'),
}, (t) => ({ byTime: index('security_events_at').on(t.at) }))

// The report the owner portal builds every two hours (and on demand).
export const security_reports = pgTable('security_reports', {
  id: serial('id').primaryKey(),
  at: ts('at'),
  level: text('level').notNull(), // ok | watch | alert
  headline: text('headline').notNull(),
  findings: jsonb('findings').$type<{ level: string; title: string; detail: string }[]>().notNull().default([]),
  stats: jsonb('stats').$type<Record<string, number>>().notNull().default({}),
  trigger: text('trigger').notNull().default('scheduled'),
})

// A heartbeat written once a minute while the server is awake. A gap between beats means the server was down or asleep.
export const server_beats = pgTable('server_beats', {
  id: serial('id').primaryKey(),
  at: ts('at'),
  boot: text('boot').notNull(), // changes every time the server starts
  reqs: integer('reqs').notNull().default(0), // requests answered in the minute
  errors: integer('errors').notNull().default(0), // answers that were server errors (5xx)
  avg_ms: integer('avg_ms').notNull().default(0),
  p95_ms: integer('p95_ms').notNull().default(0),
  max_ms: integer('max_ms').notNull().default(0),
  db_ms: integer('db_ms').notNull().default(0), // how long a trivial database question took
  lag_ms: integer('lag_ms').notNull().default(0), // how late the server's own clock ticks ran (a busy server is late)
  mem_mb: integer('mem_mb').notNull().default(0),
}, (t) => ({ byTime: index('server_beats_at').on(t.at) }))

// Devices the owner does not want counted (their own phone and computer). Matched when a visit starts: that visit is not saved.
export const ignored_devices = pgTable('ignored_devices', {
  id: serial('id').primaryKey(),
  kind: text('kind').notNull(), // visitor (one browser) | network (one internet connection, by its one-way code)
  value: text('value').notNull(),
  note: text('note'),
  created_at: ts('created_at'),
}, (t) => ({ once: unique('ignored_devices_once').on(t.kind, t.value) }))
