import type { ErrorHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { ApiError } from '../lib/errors'

/** Errors always look like { error: string, code?: string }. */
export const onError: ErrorHandler = (err, c) => {
  if (err instanceof ApiError) return c.json({ error: err.message, code: err.code }, err.status)
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status)
  if (err instanceof SyntaxError) return c.json({ error: 'Request body must be valid JSON', code: 'invalid_json' }, 400)
  console.error(err)
  return c.json({ error: 'Something went wrong on our side', code: 'internal_error' }, 500)
}
