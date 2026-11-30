export class ApiError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 502 | 503, message: string, public code?: string) { super(message) }
}
export const bad = (msg: string, code = 'validation_error') => new ApiError(400, msg, code)
export const notFound = (what: string) => new ApiError(404, `${what} not found`, 'not_found')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (s: string | undefined | null): s is string => !!s && UUID.test(s)
/** Ids that aren't UUIDs can't exist — answer 404 instead of letting Postgres throw. */
export function uuidOr404(id: string | undefined, what: string): string {
  if (!isUuid(id)) throw notFound(what)
  return id
}
