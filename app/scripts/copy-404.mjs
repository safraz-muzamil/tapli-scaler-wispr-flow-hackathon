// Static hosts that can't be told "send every path to index.html" (e.g. a Render static site whose rewrite rule is
// missing) fall back to /404.html for unknown paths. Making that file a copy of the app means deep links such as
// /q/<token> (quotation), /o/<token> (invoice) and /b/<slug> (booking page) still open the right screen.
import { copyFileSync, existsSync } from 'node:fs'

if (!existsSync('dist/index.html')) throw new Error('dist/index.html not found: run vite build first')
copyFileSync('dist/index.html', 'dist/404.html')
console.log('dist/404.html written (SPA fallback)')
