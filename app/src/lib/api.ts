// Fetch wrapper. With VITE_API_URL unset, every call is served by the in-browser mock router
// (src/mocks/handlers.ts), which implements the same paths/bodies/responses as the PRD.
// Set VITE_API_URL=https://tapli-api.onrender.com/api to hit the real backend — no other code changes.
import { ApiError, handleMock } from '@/mocks/handlers'

export { ApiError }
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
/** The app inside the Phone view frame (the iframe is named this). It signs in as the guest demo on its own,
 *  and keeps its own token, so it never touches the sign-in of the page around it. */
export const PHONE_FRAME_NAME = 'tapli-phone-demo'
export const IS_PHONE_DEMO = typeof window !== 'undefined' && window.name === PHONE_FRAME_NAME
export const TOKEN_KEY = IS_PHONE_DEMO ? 'tapli.demoToken' : 'tapli.token'

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
}
export const setToken = (t: string | null) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY) } catch { /* ignore */ }
}

async function request<T>(method: string, path: string, body?: unknown, tokenOverride?: string): Promise<T> {
  if (!BASE) {
    const { data } = await handleMock(method, path, body)
    // clone so React Query never holds a reference into the mutable mock db
    return data == null ? (data as T) : (JSON.parse(JSON.stringify(data)) as T)
  }
  const token = tokenOverride ?? getToken()
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 204) return undefined as T
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, json.error ?? 'Something went wrong', json.code)
  return json as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  delete: <T>(path: string) => request<T>('DELETE', path),
}

/** Reads with a given token without signing anyone in. Used to get the demo ready before the visitor has said yes. */
export const apiAs = (token: string) => ({ get: <T>(path: string) => request<T>('GET', path, undefined, token) })

export const qs = (params: Record<string, string | number | undefined | null>) => {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v))
  const s = u.toString()
  return s ? `?${s}` : ''
}
