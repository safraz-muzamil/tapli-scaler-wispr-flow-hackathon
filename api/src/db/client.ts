// One query API, two drivers: postgres-js against DATABASE_URL (Render/prod), or embedded PGlite
// (real Postgres compiled to WASM) when DATABASE_URL is empty — so dev and tests need no install.
import { drizzle as drizzlePg, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { drizzle as drizzleLite } from 'drizzle-orm/pglite'
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator'
import { migrate as migrateLite } from 'drizzle-orm/pglite/migrator'
import postgres from 'postgres'
import { PGlite } from '@electric-sql/pglite'
import * as schema from './schema'
import { config } from '../config'

export type DB = PostgresJsDatabase<typeof schema>
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
export type Executor = DB | Tx

export interface Database { db: DB; migrate: () => Promise<void>; close: () => Promise<void>; driver: 'postgres' | 'pglite' }

const MIGRATIONS = './drizzle'

/** @param dataDir PGlite data dir; undefined = in-memory (tests) */
export function createDatabase(opts: { url?: string; dataDir?: string | null } = {}): Database {
  const url = opts.url ?? config.databaseUrl
  if (url) {
    const client = postgres(url, { max: 10, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require' })
    const db = drizzlePg(client, { schema })
    return { db, driver: 'postgres', migrate: () => migratePg(db, { migrationsFolder: MIGRATIONS }), close: () => client.end() }
  }
  const lite = new PGlite(opts.dataDir === null ? undefined : opts.dataDir ?? './.pglite')
  const db = drizzleLite(lite, { schema }) as unknown as DB
  return { db, driver: 'pglite', migrate: () => migrateLite(db as never, { migrationsFolder: MIGRATIONS }), close: () => lite.close() }
}
