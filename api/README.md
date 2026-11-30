# Tapli API

Node 22 + TypeScript + Hono + Drizzle (PostgreSQL). Matches the original product spec and the response shapes the frontend in `../app` already consumes.

```bash
cp .env.example .env     # set JWT_SECRET; leave DATABASE_URL empty for embedded Postgres (PGlite, stored in ./.pglite)
npm install
npm run db:seed          # optional: create the guest demo workspace now (raju@rajuac.in / demo1234); add -- --reset to wipe & re-seed.
                         # Not required: POST /auth/guest creates it on first use.
npm run dev              # http://localhost:8787  (migrations run on boot)
npm test                 # end-to-end flow test on in-memory Postgres
```

Point the frontend at it: in `../app` create `.env.local` with `VITE_API_URL=http://localhost:8787/api`, restart `npm run dev`, click **Continue as Guest** (sample data) or sign up. The username `admin` (auto-renamed from `admin@gmail.com`) starts with sample data; every other account starts empty (`SAMPLE_DATA_EMAILS`, `ENABLE_GUEST_LOGIN`, optional `ADMIN_PASSWORD`).

Set `DATABASE_URL` to use a real Postgres (Render/Supabase/local). `npm run db:generate` after editing `src/db/schema.ts`.

## Stage status
1. Auth, leads, quotes, orders, payments, expenses, clients, dashboard, lead-machine, ad-links — **done**
2. Pine Labs payment links — **built, off until credentials** (`PINE_LABS_ENABLED=false` → safe stub)
3. Public pages (`/public/vendor/:slug`, `/public/enquiry/:slug`, `/public/quote/:token`, `/public/order/:token`, `/lead-machine/track`) — **done**
4. Vobiz missed call → ElevenLabs callback → lead — **built, off until credentials** (each webhook answers `503 not_configured` until its secret is set)
5. WhatsApp helper + templates (`src/services/whatsapp.ts`) — **done**. `GET /api/leads/:id/whatsapp?template=send_price` and `GET /api/orders/:id/whatsapp?template=payment_reminder|order_done` return `{ template, phone, message, url }`; the three short Hinglish messages are parity-tested against the frontend's `waLink.ts`.

Everything above is covered by `npm test` (59 tests). Pine Labs and ElevenLabs are tested against mocked HTTP only — **nothing has been run against the live providers yet.**

## Connecting Pine Labs (stage 2)
1. `.env`: `PINE_LABS_ENABLED=true`, `PINE_LABS_CLIENT_ID`, `PINE_LABS_CLIENT_SECRET` (UAT base URL is the default).
2. Restart. "Send Payment Link" now creates real links; a poller checks every pending link every 15s and marks it paid when Pine reports `PROCESSED`.
3. Optional faster path: email pgsupport@pinelabs.com to enable webhooks → point them at `POST /api/webhooks/pine-labs` and set `PINE_LABS_WEBHOOK_SECRET` (the dashboard's base64 secret). The webhook only uses the payload to find the link id, then asks Pine for the real status.
4. Extra endpoints: `POST /api/public/quote/:token/accept` (customer accepts → order + advance link → `payment_link_url`), `POST /api/public/order/:token/pay-link` (Pay Now), `POST /api/orders/:id/payment-link/resend` (re-send Pine's SMS/email).
5. **Frontend:** the customer pages still call the demo `/mock/public/*` routes. Before going live switch two calls — `QuotePage` Accept & Pay → `POST /public/quote/:token/accept`, `OrderPage` Pay Now → `POST /public/order/:token/pay-link` — and `window.location = payment_link_url`. Then set `ENABLE_MOCK_ROUTES=false`.

Notes: the PRD's `create_payment_link` / `get_payment_link_by_id` / `resend_payment_link_notification` / `cancel_payment_link` are implemented as plain REST calls (`PineLabsClient` in `src/services/pine-labs.ts`) because Pine's official agent toolkit (`@plural_pinelabs/agent-toolkit`) only ships order/refund tools. Pine's "paid" status is `PROCESSED`. Pine only cancels `CREATED`/`CLICKED` links.

## Connecting Vobiz + ElevenLabs (stage 4)
Env: `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `ELEVENLABS_PHONE_NUMBER_ID`, `ELEVENLABS_WEBHOOK_SECRET`, `VOBIZ_WEBHOOK_TOKEN`.
1. **Vobiz → us:** missed-call webhook to `POST https://<api>/api/webhooks/vobiz?vendor=<slug>&token=<VOBIZ_WEBHOOK_TOKEN>` (or send the token as `Authorization: Bearer` / `X-Vobiz-Token`). Caller/callee fields are matched leniently (`from|caller|caller_id|…`, `to|called|did|…`); form-encoded and JSON both work. Without `?vendor=`, the vendor is found by the number saved at `PATCH /auth/me {"settings":{"vobiz_number":"…"}}` or their phone.
2. **us → ElevenLabs:** we call `POST /v1/convai/sip-trunk/outbound-call` with dynamic variables `business_name`, `vendor_slug`, `vendor_id`, `customer_phone` — reference them in the agent prompt as `{{business_name}}` etc. One callback per customer per 10 minutes.
3. **ElevenLabs → us (after the call):** add a post-call webhook → `POST /api/webhooks/elevenlabs` (HMAC; use the secret ElevenLabs shows as `ELEVENLABS_WEBHOOK_SECRET`). Configure data collection items named `name`, `service`, `date`, `notes` on the agent; they become the lead.
4. **Optional mid-call tool:** a `save_lead` server tool → `POST /api/webhooks/elevenlabs/lead`, header `Authorization: Bearer <ELEVENLABS_WEBHOOK_SECRET>`, body `{conversation_id, phone, name, service, event_date, notes}`. The post-call webhook updates that same lead instead of creating a second.
5. Vendors can switch the callback off: `PATCH /auth/me {"settings":{"ai_callback_enabled":false}}`.

Assumptions to confirm on the first live run: ElevenLabs' `ElevenLabs-Signature` format (`t=<unix>,v0=<hex>`), Vobiz's field names, and Pine's webhook payload (handled defensively as above).

### Call Assistant settings and results

The vendor decides which missed calls get a callback. `GET/PUT /api/voice/settings` read and save the toggles (kept in `vendors.settings.auto_voice`), and `POST /webhooks/vobiz` follows them (rules in `src/lib/voice-rules.ts`):

| Setting | Default | What it does |
| --- | --- | --- |
| `enabled` | on | Master switch |
| `mode` | `missed` | `all` also follows up calls the vendor answered |
| `only_unknown` | on | Skip numbers already in All Customers |
| `skip_not_interested` | on | Skip customers marked Not Interested |
| `mobile_only` | on | Skip numbers that are not mobile (1800, 140 series, most landlines; a few codes such as 79 and 80 look like mobiles) |
| `working_hours_only`, `hours_from`, `hours_to` | on, 9 to 19 | Only call inside these hours (India time) |
| `no_night` | on | Never call before 9 AM or after 9 PM (India limits automated commercial calls to those hours; check the current TRAI rule) |
| `skip_sundays` | off | No Sunday calls |
| `wait_minutes` | 5 | Wait before calling (0, 5, 15, 30). Done by a scheduler that checks every 30 seconds |
| `retries` | 1 | Extra tries when nobody picks up, one hour apart |
| `once_a_day`, `daily_limit` | on, 25 | One callback per number per day, and a cap on all callbacks |
| `auto_add_customer` | on | Add the caller as a New Customer when they give details |
| `language` | `auto` | Passed to the agent as the `language` variable |

Every call ends as one **result** (`customer_added`, `wrong_number`, `other_service`, `other_date`, `asked_after`, `declined`, `no_answer`, `voicemail`, `busy`, `skipped_*` ...), stored in `calls.extracted_data.result` and shown as one line in the app's call log. A call Call Assistant chose not to make still gets a row, with the reason. A customer is only ever added by a call somebody picked up.

To have the agent report the result itself, add a data-collection item called `call_result` in ElevenLabs with one of those values (free text such as "wrong number" or "voicemail" is understood too). Without it, a call somebody picked up counts as a new customer.

## Owner portal (super admin) and visitor analytics

A private dashboard at `/mouadh` on the website for **one person only** (the owner). There is no sign-up and no "forgot password" page. It shows who is on the site now, past visitors, their device / system / browser, which link sent them, and what each visitor did (a step-by-step list, plus a screen replay of the landing page and the guest demo). It also shows sign-ups, a safety checklist and a sign-in history.

### Set it up (once, on the host)

```bash
cd api
npm run admin:hash      # asks for a password (12+ characters), prints SUPERADMIN_PASSWORD_HASH
npm run admin:totp      # optional but recommended: prints SUPERADMIN_TOTP_SECRET and a setup link for an authenticator app
```

Put `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD_HASH` and `SUPERADMIN_TOTP_SECRET` in the **host's environment** (Render dashboard, "Environment"), never in the repo. Until they are set, the portal answers "not found" to everyone. The hash is one-way: nobody can turn it back into your password.

### Pages in the portal

Overview, Visitors (with a step-by-step timeline and screen replay), **Accounts** (full email and phone for every shop, and a Delete button that removes a shop with its customers and orders; the shared demo is protected and every delete is written to the sign-in history), **Locations** (where visitors are), **Insights** (busiest hours, which links bring demo users, language picked, change since the period before), Accounts, and Safety and system.

The portal lives at **`/mouadh`** on the website and on the API. Using a name nobody guesses cuts down on random scanning, but it is not what protects it: the login, the token and the "not found" answers do.

### Keeping the server awake (why the demo can take a minute to open)

Render's free web service stops after 15 quiet minutes, and waking it takes 30 to 60 seconds. Anyone who presses "Continue as Guest" in that moment waits. Three things help, from cheapest to best:

1. The website already pings the server the moment any page opens (and every 4 minutes while open), and the demo button keeps trying for up to 100 seconds, with a friendly "Waking up the demo" line, instead of failing.
2. **Free outside pinger (recommended):** create a free monitor at uptimerobot.com for `https://YOUR-API.onrender.com/health` with a 5-minute interval. The server then never goes to sleep. (GitHub Actions can do this too, but a private repository runs out of free minutes.)
3. **Paid always-on plan** for the backend in Render (about $7 a month). Nothing ever sleeps and there is no waiting at all.

### Server health (Safety and system page)

The server times every request and saves a "beat" each minute. The page shows uptime, average and slowest answer times, error rate, database reply time, how busy the server is, memory, a speed chart, **downtime** (any stretch with no beat: crash, redeploy or a free host asleep), **storage used** against `STORAGE_LIMIT_MB` (default 512), a size for each table, and the slowest pages. Beats are kept for 30 days. It cannot see a problem that stops the whole server from running at the moment you look; for that, add a free outside checker such as UptimeRobot on `/health`.

### Google Analytics (optional)

Set `VITE_GA_ID` (like `G-ABC123XYZ`) in the **website's** environment on Render and redeploy the website. Empty means it is not loaded at all. It follows the same rules as tapli's own counting: nothing for "Do Not Track", the "Turn tracking off" switch, the Phone view, the owner portal, or customers' private links. Advertising features are off. Add Google Analytics to your privacy notice and ask your lawyer about consent in India.

### Attack watch (Safety and system page)

Every **2 hours** (first one a minute after the server starts) the server writes a short report, and you can press **Check now** any time. It looks at the last 2 hours and says *All clear*, *Keep an eye* or *Possible attack*. It checks: wrong tries and lock-outs on your owner login, password guessing on shop sign-in (including many tries from one address), sign-up floods, requests turned away for coming too fast, robot traffic and one-address scraping, sudden traffic spikes, and unsafe settings (weak secret, demo routes on in production, open CORS, no authenticator code). Only a one-way code of each address is kept, for 90 days; reports are kept for 180 days.

There is no "forgot password" button in tapli yet, so nothing is counted for it. When one is added, call `logSecurity('reset_request', ip)` from it and the check will count it by itself.

### How it is locked

- Credentials exist only in the host environment. The password is stored as a slow salted hash (scrypt); an optional 6-digit authenticator code is the second step.
- Every `/mouadh` request needs a signed token that lasts 8 hours (`SUPERADMIN_SESSION_HOURS`). Without one, **every** admin address, even a made-up one, answers `404`, so a stranger cannot tell what exists.
- 5 wrong sign-ins from one address lock it for 15 minutes. The error message is always the same, whether the email, password or code was wrong. Every attempt goes in the audit log (shown on the "Safety and system" page).
- The token lives only in the browser tab (`sessionStorage`), never in the address bar, a cookie or `localStorage`. Closing the tab signs you out.
- Replies are `no-store`, `noindex`, cannot be framed, and use a strict content policy. CORS allows only your website.
- The admin screens are a separate code file that is downloaded only when someone opens `/mouadh`.

**What the browser's Network tab shows:** any website, including this one, shows its own network calls to anyone who presses F12. That cannot be hidden. What matters is that every call is refused without the right token, nothing secret is in the website's code, and errors say nothing useful. The `/mouadh` screens are not part of the public website's code at all.

### What is recorded about visitors (and what is not)

| Kept | Never kept |
| --- | --- |
| Visit time, pages opened, buttons tapped (their words only) | Anything typed into a box (passwords, names, numbers) |
| Device type, system, browser, screen size, language, time zone, and an approximate place (country, state, nearest city, found on the server from the network address, nobody is asked for permission) | The visitor's IP address (only a salted one-way code, to tell visits apart; the place is worked out first, then the address is thrown away) |
| The site that sent them (LinkedIn, WhatsApp, Google ...) and `utm_` tags | Customers' names, phone numbers or amounts |
| A screen replay, **only** on the landing page, sign-in pages and the guest demo (fake data) | Any replay, or button words, once someone is signed in to a real account, or on a customer's link (`/b`, `/q`, `/o`): only the page name is kept there |

The server re-checks all of this, whatever the browser sends: phone numbers and emails in button words are masked, customer link secrets are removed, and recordings are capped at 8 MB per visit. The tracker is off for visitors who send "Do Not Track" or who press the switch at the bottom of the landing page, and it never runs inside the admin pages or the Phone view preview. Visits are deleted after `ANALYTICS_RETENTION_DAYS` (90) and replays after `ANALYTICS_REPLAY_RETENTION_DAYS` (30). `ANALYTICS_ENABLED=false` switches everything off.

The landing page tells visitors this in one line. If you will have many visitors from India, ask your lawyer whether that line is enough consent for your case (the DPDP Act).

## Schema additions beyond the PRD (the frontend needs them)
`clients` table (address/notes), `leads.deleted_at`, `quotes.number`, `orders.token`, `payments.notes`; lead status `converted`; vendor `settings.vobiz_number` / `settings.ai_callback_enabled`.
