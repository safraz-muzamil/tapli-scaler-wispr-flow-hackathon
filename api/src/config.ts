import 'dotenv/config'

const bool = (v: string | undefined, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(v.toLowerCase()))

const nodeEnv = process.env.NODE_ENV ?? 'development'
export const demoMode = process.env.TAPLI_DEMO === '1'
const isProd = nodeEnv === 'production'

export const config = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT ?? 8787),
  databaseUrl: (demoMode ? process.env.DEMO_DATABASE_URL : process.env.DATABASE_URL) || '',
  jwtSecret: process.env.JWT_SECRET ?? '',
  appUrl: (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGIN ?? process.env.APP_URL ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  enableMockRoutes: bool(process.env.ENABLE_MOCK_ROUTES, !isProd),
  /** "Continue as Guest": POST /auth/guest opens the shared demo vendor (sample data). Set false to disable. */
  enableGuestLogin: bool(process.env.ENABLE_GUEST_LOGIN, true),
  /** Optional: set in the host environment (NOT in the repo) to create/maintain the "admin" account with this password. */
  adminPassword: demoMode ? (process.env.DEMO_VOICE_ADMIN_PASSWORD?.length ?? 0) >= 24 ? process.env.DEMO_VOICE_ADMIN_PASSWORD! : '' : process.env.ADMIN_PASSWORD ?? '',
  /** Accounts that get sample data when they sign up (or log in while still empty). Comma separated. */
  sampleDataEmails: (process.env.SAMPLE_DATA_EMAILS ?? 'admin,legacy-admin@demo.invalid').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  /** Business timezone: "today", follow-up dates etc. are evaluated in IST. */
  timezone: 'Asia/Kolkata',
  pine: {
    enabled: !demoMode && bool(process.env.PINE_LABS_ENABLED, false),
    baseUrl: (process.env.PINE_LABS_BASE_URL ?? 'https://pluraluat.v2.pinepg.in/api').replace(/\/$/, ''),
    clientId: process.env.PINE_LABS_CLIENT_ID ?? '',
    clientSecret: process.env.PINE_LABS_CLIENT_SECRET ?? '',
    /** base64 secret from the Pine Labs dashboard (Settings → Webhooks); required to accept /webhooks/pine-labs */
    webhookSecret: process.env.PINE_LABS_WEBHOOK_SECRET ?? '',
    pollIntervalMs: Number(process.env.PINE_LABS_POLL_INTERVAL_MS ?? 15_000),
  },
  elevenlabs: {
    apiKey: demoMode ? '' : process.env.ELEVENLABS_API_KEY ?? '',
    agentId: process.env.ELEVENLABS_AGENT_ID ?? '',
    phoneNumberId: process.env.ELEVENLABS_PHONE_NUMBER_ID ?? '',
    webhookSecret: process.env.ELEVENLABS_WEBHOOK_SECRET ?? '',
    baseUrl: (process.env.ELEVENLABS_BASE_URL ?? 'https://api.in.residency.elevenlabs.io').replace(/\/$/, ''),
  },
  vobizToken: demoMode ? '' : process.env.VOBIZ_WEBHOOK_TOKEN ?? '',
  /**
   * The super admin: ONE person (the owner) who can open the /admin portal. There is no sign-up and no database account.
   * Set the email and a password HASH (make one with `npm run admin:hash`) in the host's environment, never in the repo.
   * SUPERADMIN_TOTP_SECRET is optional: when set, login also needs a 6-digit code from an authenticator app (`npm run admin:totp`).
   */
  superAdmin: {
    email: (process.env.SUPERADMIN_EMAIL ?? '').trim().toLowerCase(),
    passwordHash: demoMode ? '' : process.env.SUPERADMIN_PASSWORD_HASH ?? '',
    totpSecret: process.env.SUPERADMIN_TOTP_SECRET ?? '',
    sessionHours: Number(process.env.SUPERADMIN_SESSION_HOURS ?? 8),
  },
  /** Visitor analytics: what the landing page and the guest demo record, and for how long it is kept. */
  analytics: {
    enabled: false,
    retentionDays: Number(process.env.ANALYTICS_RETENTION_DAYS ?? 90),
    replayRetentionDays: Number(process.env.ANALYTICS_REPLAY_RETENTION_DAYS ?? 30),
  },
}

/** Missed-call AI callback can run only when the key, agent and phone number are all present. */
export const elevenLabsReady = () => !!(config.elevenlabs.apiKey && config.elevenlabs.agentId && config.elevenlabs.phoneNumberId)
export const superAdminReady = () => !!(config.superAdmin.email && config.superAdmin.passwordHash)
export const pineReady = () => config.pine.enabled && !!(config.pine.clientId && config.pine.clientSecret)

export function assertConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 16) throw new Error('JWT_SECRET must be set (16+ chars)')
  if (config.isProd && !demoMode && !config.databaseUrl && process.env.ALLOW_EMBEDDED_DB !== 'true') throw new Error('DATABASE_URL is required in production (or set ALLOW_EMBEDDED_DB=true for a throwaway demo)')
  if (config.pine.enabled && !(config.pine.clientId && config.pine.clientSecret)) throw new Error('PINE_LABS_ENABLED=true needs PINE_LABS_CLIENT_ID and PINE_LABS_CLIENT_SECRET')
}
