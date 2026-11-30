// Makes a secret for the authenticator-app code (Google Authenticator, Authy, 1Password ...). Optional, but strongly recommended.
//   npm run admin:totp
// Scan the link as a QR code (or type the secret into the app), then put the SECRET line in the host's environment.
import { newTotpSecret } from '../src/lib/totp'

const secret = newTotpSecret()
console.log('\nAdd this to your environment:\n')
console.log(`SUPERADMIN_TOTP_SECRET=${secret}`)
console.log('\nThen add it to your authenticator app. Type the secret in by hand, or open this link on a device with the app:\n')
console.log(`otpauth://totp/tapli%20admin?secret=${secret}&issuer=tapli&digits=6&period=30\n`)
