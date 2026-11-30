// Makes the password hash for the super admin login.
//   npm run admin:hash                (asks for the password; nothing is shown or saved)
//   echo -n 'the password' | npm run admin:hash
// Put the printed line in the HOST's environment (Render dashboard, or api/.env on your own computer). Never commit it.
import { createInterface } from 'node:readline'
import { hashPassword } from '../src/lib/password'

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) { let t = ''; for await (const chunk of process.stdin) t += chunk; return t.replace(/\r?\n$/, '') }
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  // hide what is typed
  ;(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => undefined
  process.stdout.write('New admin password (12+ characters, input is hidden): ')
  const pw = await new Promise<string>((res) => rl.question('', (a) => { rl.close(); res(a) }))
  process.stdout.write('\n')
  return pw
}

const pw = await readPassword()
if (pw.length < 12) { console.error('Use at least 12 characters. A long phrase is better than a short tricky word.'); process.exit(1) }
console.log('\nAdd this to your environment:\n')
console.log(`SUPERADMIN_PASSWORD_HASH=${await hashPassword(pw)}`)
console.log('\nAlso set SUPERADMIN_EMAIL to the email you will sign in with.')
