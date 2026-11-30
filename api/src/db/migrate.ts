import { createDatabase } from './client'

const database = createDatabase()
await database.migrate()
console.log(`Migrated (${database.driver})`)
await database.close()
