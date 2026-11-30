import { defineConfig } from 'vitest/config'

// Several tests hash passwords (scrypt) and seed sample data into an in-memory Postgres; give them room on slow machines.
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } })
