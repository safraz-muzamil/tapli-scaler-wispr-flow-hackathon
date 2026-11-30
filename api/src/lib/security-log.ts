// A small log of the things an attacker does, so the owner portal can spot them. Fire and forget: it never slows or breaks a request.
import type { DB } from '../db/client'
import { security_events } from '../db/schema'
import { ipHash } from '../routes/track'

let sink: DB | null = null
export const initSecurityLog = (db: DB) => { sink = db }

export function logSecurity(kind: 'login_fail' | 'signup' | 'rate_limited' | 'reset_request', ip: string, detail?: string) {
  if (!sink) return
  void sink.insert(security_events).values({ kind, ip_hash: ipHash(ip), detail: detail?.slice(0, 80) ?? null }).catch(() => undefined)
}
