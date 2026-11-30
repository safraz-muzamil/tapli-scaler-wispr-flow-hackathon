# Tapli

**Scaler × Wispr Flow: Build for Bharat** · Livelihoods and small business

Tapli is a voice-first back office for people who work with their hands: AC technicians, electricians, plumbers, mechanics and small crews. It takes a job from a missed call to a collected payment, and brings the customer back when the work is due again.

## Live demo

**https://tapli-web-589728873754.asia-south1.run.app/**

Open it and choose **Continue as Guest**. Use Chrome and allow the microphone for the voice features. The hosted demo shares one Gemini API key, which has usage limits. If a live call cannot start, **Simulate a missed call** and **Tapli calls** play a short sample call. To use your own limit, run it yourself as below.

## What it does

- **AI Receptionist:** rings back a missed caller, talks in English, Hindi or Tamil, and saves the customer. In the demo you play the caller in your browser. No telephone call is placed.
- **Ask Tapli:** say "Show me Anita's order" to open it, or add a walk-in by voice. It asks for the phone number if you leave it out.
- **Old Customers:** job history, repeat-service reminders, and **Tapli calls**, which books the next service.
- **The rest of the job:** new customers, prices on WhatsApp, orders, payments, costs and profit, in three languages.

## Run it with Docker, using your own Gemini key

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```sh
git clone -b hackathon https://github.com/safraz-muzamil/tapli-scaler-wispr-flow-hackathon.git
cd tapli-scaler-wispr-flow-hackathon
cp .env.example .env
```

Open `.env`, put your key after `GEMINI_API_KEY=`, then run:

```sh
docker compose up --build
```

Open **http://localhost:8080** and choose **Continue as Guest**.

- **No key?** Everything except live voice works, and the call screens play a sample call.
- **Your key stays private.** `.env` is ignored by Git. Only the voice server reads the key, at run time. It is never built into the web app or an image.
- **Port already in use?** Change `WEB_PORT`, `API_PORT` or `VOICE_PORT` in `.env`, then run the command again.
- **Demo data** lives inside the container and starts fresh when the container is recreated.
- **Stop:** `docker compose down`.

## How it works

| Part | What it is |
| --- | --- |
| [`app/`](app) | React 18, Vite, TypeScript, Tailwind. English, Hindi and Tamil. |
| [`api/`](api) | Node 22, Hono, Drizzle ORM. PostgreSQL, or an embedded database for the demo. |
| [`voice-server/`](voice-server) | A WebSocket bridge to the Gemini Live API. It checks tool calls before anything is saved, limits each address, and caps each call at 3 minutes. |

Ask Tapli searches run in the signed-in browser, so the voice server never reads your customer list. Through Ask Tapli, adding a walk-in is the only change it can make to your records. Live voice sends speech to Google's Gemini API, so test with made-up names and numbers.

## Tests

With Node 22 or newer, from the project folder:

```sh
(cd api && npm ci && JWT_SECRET=any-long-test-only-string npm test)
(cd voice-server && npm install && npm test)
(cd app && npm ci && npm run build && npm run i18n:check)
```

One API test about the missed-call callback expects daytime in India, so it can fail when run at night.

## Not included here

The demo shop photo, the product film, pitch decks, brand source files and the Android project are left out of this public copy.
