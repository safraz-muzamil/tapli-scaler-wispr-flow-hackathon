# Tapli

**Scaler × Wispr Flow — Build for Bharat** · Livelihoods and small business

Plumbers, electricians, AC technicians, mechanics, and other service businesses often take customer details while working away from a desk. Tapli gives them a voice entry point into a CRM for leads, customers, quotes, and orders.

## Run the judge demo

Install Docker with Compose and run from this directory:

```sh
docker compose up
```

Open **http://localhost:8080** and choose **Continue as Guest**. Docker needs registry and npm access on the first build unless dependencies are cached. No environment file, external account, or API key is needed for the default stack.

Nginx serves the React application and sends same-origin API requests to Hono. Hono migrates a persistent PGlite database, creates a private signing key and seeds an isolated synthetic workspace on guest entry. `docker compose down` retains the named volume. Adding `-v` deletes local demo data.

## Hosted guest demo

The hosted edition runs the web image with the browser demo database. Each browser gets the original seeded CRM scenarios and saves changes to its own local storage. Clearing site data resets the demo. The receptionist speaks through browser synthesis and waits for microphone replies about name, service, and callback number. It records the request in the demo CRM. No telephone call is placed.

## Capture a lead by voice

1. Use a desktop Chrome browser with a microphone. Open **Ask Tapli**, then **Start microphone**.
2. Allow microphone access. Say “Name Asha Demo, phone one zero zero zero zero zero zero zero zero eight, service AC repair.”
3. Review the transcript and editable name, number, and service. Select **Confirm lead**.
4. Tapli saves through the local API, opens the leads view, and plays browser speech confirmation when synthesis is available.

Use localhost or HTTPS for microphone access. Browser speech recognition may use the browser provider's network service and may require internet. The English, Hindi, and Tamil app locales remain available. Recognition and installed voice quality vary by browser and locale. The text fields are an accessibility fallback. Use synthetic data when testing, particularly when browser speech is processed by a provider.

## Integrations

The standard demo has no live payment processing, outbound calls, provider callbacks, analytics, or replay. Checkout and sample telephone call records are simulated. Live Gemini voice requires an authorized Tapli account, server-side Gemini key, allowed browser origin, and relay API URL. The optional relay is outside the default startup. Use the service environment examples to configure an isolated enhanced deployment and set the web build's public relay URL. For an isolated local live demo, set a strong runtime `DEMO_VOICE_ADMIN_PASSWORD`, set `VOICE_ALLOWED_EMAILS=admin` and `VITE_VOICE_URL=ws://localhost:8081`, supply the Gemini key securely in the shell environment, then start with `docker compose --profile live up --build`. Sign in as `admin` for live voice. A paid key alone grants no access. Additional provider availability and usage charges depend on the provider account.

Never place keys in Vite variables. Keep enhanced credentials in server runtime configuration or Secret Manager. See [deployment](DEPLOYMENT.md) for the isolated Cloud Run design.

## Troubleshooting

If startup fails, inspect `docker compose ps` and `docker compose logs api web`. If port 8080 is occupied, free the port or update the published port and app origin together. If the microphone fails, check browser permissions, OS audio input, locale, and connectivity. Try text entry for ordinary CRM use and use a supported browser for the voice test.
