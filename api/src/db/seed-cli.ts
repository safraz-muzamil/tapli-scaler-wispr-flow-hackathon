import { createDatabase } from './client'
import { DEMO_EMAIL, DEMO_PASSWORD, seedDemo } from './seed'

const database = createDatabase()
await database.migrate()
const r = await seedDemo(database.db, { reset: process.argv.includes('--reset') })
console.log(r.created ? `Seeded demo vendor ${DEMO_EMAIL} / ${DEMO_PASSWORD}` : 'Demo vendor already exists (use --reset to re-seed)')
await database.close()
