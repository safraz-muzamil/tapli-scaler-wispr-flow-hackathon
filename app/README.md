# Tapli — frontend (desktop-first)

React 18 + Vite + TypeScript + Tailwind (brand tokens from `../brand`) + shadcn-style Radix components + TanStack Query + React Router.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
```

Node isn't on your shell PATH on this Mac; a Node 22 copy sits at `~/Desktop/node-v22.14.0-darwin-arm64`. Either install Node (nodejs.org) or run
`export PATH=~/Desktop/node-v22.14.0-darwin-arm64/bin:$PATH` first.

## Mock backend → real backend
`src/lib/api.ts` is the only fetch wrapper. With `VITE_API_URL` unset it routes every call to `src/mocks/handlers.ts`, which implements the PRD endpoints
(same paths, query params, bodies, responses; money in paise). Data lives in `localStorage` (`src/mocks/db.ts`) so public pages opened in a new tab share state with the app.
Set `VITE_API_URL=https://tapli-api.onrender.com/api` to hit the real API — hooks and components don't change.
Settings → "Reset demo data" restores the seed.

## Deviations / additions to the PRD contracts (tell the backend)
- Lead status adds `converted` (PRD stats reference it but the status list omits it); leads gain `order_id`.
- Order list/detail items include `token` (needed for `/o/:token`).
- Percent discounts go over the wire as basis points (1000 = 10%), flat discounts as paise.
- Mock-only routes (`/mock/*`) stand in for Pine Labs hosted checkout/webhook: quote "Accept & Pay", invoice "Pay Now", and "Simulate paid" on a pending link.
- Lead Machine / Ad Links add an archived-history baseline to live counts so the analytics have volume.
