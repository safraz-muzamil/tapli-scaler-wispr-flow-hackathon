// Shared types. Shapes match the PRD "Data Model" + API contracts. Money = integer paise.

export type LeadStatus = 'new' | 'follow_up' | 'quoted' | 'ready' | 'lost' | 'draft' | 'converted'
export type LeadSource = 'manual' | 'booknow' | 'ai_call' | `ad:${string}`
export type OrderStatus = 'new' | 'advance_pending' | 'partly_paid' | 'paid' | 'completed' | 'cancelled'
export type PaymentMethod = 'upi' | 'cash' | 'card' | 'bank_transfer' | 'pine_labs'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded'
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'expired'

export interface ServiceItem { name: string; default_rate: number }

export interface Vendor {
  id: string
  email: string
  business_name: string
  phone: string
  slug: string
  brand_color: string
  logo_url: string | null
  welcome_message: string | null
  services: ServiceItem[]
  settings: Record<string, unknown>
  /** the shared "Continue as Guest" workspace */
  is_guest?: boolean
}

export interface Lead {
  id: string
  name: string
  phone: string
  service: string | null
  status: LeadStatus
  source: LeadSource
  event_date: string | null
  notes: string | null
  quote_amount: number | null
  quote_id: string | null
  created_at: string
  updated_at: string
  follow_up_date: string | null
  // extra (present on backend `leads` table, harmless on list)
  utm_source?: string | null
  utm_medium?: string | null
  utm_campaign?: string | null
  order_id?: string | null
}

export interface QuoteItem { name: string; qty: number; rate: number; amount: number }
export type QuoteDiscount = { type: 'flat' | 'percent'; value: number } | null // flat = paise, percent = basis points (1000 = 10%)

export interface Quote {
  id: string
  lead_id: string
  token: string
  items: QuoteItem[]
  subtotal: number
  discount_type: 'flat' | 'percent' | null
  discount_value: number | null
  total_amount: number
  notes: string | null
  status: QuoteStatus
  number: string
  created_at: string
}

export interface Payment {
  id: string
  order_id: string
  amount: number
  method: PaymentMethod
  status: PaymentStatus
  pine_link_id: string | null
  pine_link_url: string | null
  reference: string | null
  notes?: string | null
  date: string
  created_at: string
}

export interface Expense {
  id: string
  order_id: string
  description: string
  amount: number
  date: string
}

export interface EventLog {
  id: string
  entity_type: 'lead' | 'order' | 'payment'
  entity_id: string
  action: string
  details: Record<string, unknown> | null
  created_at: string
}

export interface Order {
  id: string
  order_number: number
  token: string
  lead_id: string | null
  quote_id: string | null
  client_name: string
  client_phone: string
  service: string | null
  status: OrderStatus
  total_amount: number
  collected: number
  due: number
  expenses_total: number
  net_profit: number | null // null when no expenses logged
  next_payment_date: string | null
  event_date: string | null
  created_at: string
  updated_at: string
}

export interface OrderDetailData extends Order {
  notes: string | null
  items: QuoteItem[]
  discount_type: 'flat' | 'percent' | null
  discount_value: number | null
  subtotal: number
  payments: Payment[]
  expenses: Expense[]
  events: EventLog[]
}

export interface LeadDetailData extends Lead {
  quotes: Quote[]
  events: EventLog[]
}

export interface Client {
  id: string
  name: string
  phone: string
  address: string | null
  leads_count: number
  orders_count: number
  total_business: number
  outstanding_due: number
  last_activity_at: string
  /** Old Customers (repeat work) */
  is_old?: boolean
  last_job?: string | null
  last_job_date?: string | null
  call_again_date?: string | null
  reminder_off?: boolean
  repeat_after_months?: number
}

export interface ClientDetailData extends Client {
  leads: Lead[]
  orders: Order[]
  notes: string | null
}

export interface Stats {
  open_leads: number
  booked_value: number
  collected: number
  due: number
  overdue: number
  today_followups: number
  today_payments_due: number
  today_new_leads: number
}

export interface Task {
  type: 'followup' | 'payment_due' | 'new_lead' | 'call_again'
  title: string
  subtitle: string
  entity_type: 'lead' | 'order' | 'client'
  entity_id: string
  time: string | null
  /** structured fields so the app can word the task itself in the user's language (title/subtitle stay English) */
  name?: string
  service?: string | null
  order_number?: number
}

export interface OrdersResponse {
  orders: Order[]
  total: number
  page: number
  summary: { booked_value: number; collected: number; due: number; overdue: number }
}

export interface LeadMachineStats {
  funnel: { opened: number; started: number; submitted: number; quoted: number; converted: number }
  by_source: { source: string; leads: number; quoted: number; converted: number; value: number }[]
}

export interface AdLinksResponse {
  vendor_slug: string
  base_url: string
  channels: {
    channel: string
    utm_source: string
    full_url: string
    leads_count: number
    converted_count: number
    revenue: number
  }[]
}

export interface ExpensesResponse {
  summary: { total_revenue: number; total_expenses: number; net_profit: number; margin_pct: number }
  by_order: {
    order_id: string
    order_number: number
    /** the day the order was made, YYYY-MM-DD (India time) */
    order_date: string
    client_name: string
    service: string | null
    revenue: number
    expenses_total: number
    profit: number
    margin_pct: number
    expenses: Expense[]
  }[]
}

export interface PublicVendor {
  business_name: string
  logo_url: string | null
  brand_color: string
  welcome_message: string | null
  services: string[]
  phone?: string
}

export interface PublicQuoteResponse {
  vendor: { business_name: string; phone: string; logo_url: string | null; brand_color: string }
  quote: {
    number: string
    date: string
    items: QuoteItem[]
    subtotal: number
    discount: { type: 'flat' | 'percent'; value: number; amount: number } | null
    total: number
    notes: string | null
    status: QuoteStatus
  }
  client: { name: string; phone: string }
  payment_link_url: string | null
}

export interface PublicOrderResponse {
  vendor: { business_name: string; phone: string; logo_url: string | null; brand_color: string }
  order: {
    number: number
    date: string
    items: QuoteItem[]
    subtotal: number
    discount: { type: 'flat' | 'percent'; value: number; amount: number } | null
    total: number
    status: OrderStatus
  }
  client: { name: string; phone: string }
  payments: { date: string; amount: number; method: PaymentMethod; status: PaymentStatus }[]
  balance_due: number
  payment_link_url: string | null
}

export interface PaymentLinkResponse {
  link_id: string
  link_url: string
  short_url: string
  amount: number
  expires_at: string
}

export interface VoicePlan { price: number; minutes: number; currency: string }
export type VoiceOutcome = 'picked_up' | 'declined' | 'no_answer' | 'skipped'
/** What a call ended as; the call log shows one line of text for each. */
export interface VoiceCall {
  id: string; created_at: string; seconds: number; result: string; outcome: VoiceOutcome
  /** only ever true for a call somebody picked up */
  customer_added: boolean
  name: string | null; service: string | null; date: string | null
}
export interface VoiceSettings {
  enabled: boolean
  mode: 'missed' | 'all'
  only_unknown: boolean
  skip_not_interested: boolean
  mobile_only: boolean
  working_hours_only: boolean
  hours_from: number
  hours_to: number
  no_night: boolean
  skip_sundays: boolean
  wait_minutes: number
  retries: number
  once_a_day: boolean
  daily_limit: number
  auto_add_customer: boolean
  language: 'auto' | 'en' | 'hi' | 'ta'
}
export interface VoiceSettingsResponse { settings: VoiceSettings; options: { wait_minutes: number[]; retries: number[]; daily_limit: number[] } }
/** AI Receptionist: numbers for the guest workspace, just the plan for every other account. */
export type VoiceStats =
  | { guest: false; plan: VoicePlan }
  | { guest: true; plan: VoicePlan; called: number; picked_up: number; customers_added: number; minutes: number; log: VoiceCall[] }
