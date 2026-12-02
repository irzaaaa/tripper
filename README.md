# Tripper

Tripper is a trip planner and traveller community. Explore destinations, build an itinerary with Google Maps places, find other travellers, review places and track your travel budget. The browser uses the same-origin Express API.

## Run locally

Use Node.js 22.12 or newer. Copy `.env.example` to `.env`. For Supabase, set `SUPABASE_DATABASE_URL` to the private **Transaction pooler** PostgreSQL URI from **Connect** in the project dashboard. The public Supabase URL and publishable key are for client-facing APIs and do not open the server's PostgreSQL connection.

```sh
npm ci
npm run db:setup
npm run dev
```

Open `http://localhost:5173`. With no Supabase URI, local development can use the original MongoDB database via `MONGODB_URI`; omit `db:setup` in that case. For another device on the same Wi-Fi, run `ipconfig` on Windows and use the host Wi-Fi IPv4 address with port 5173, or use Vite's printed **Network** URL. Vite proxies the API from the same origin. Express and local MongoDB can remain on loopback.

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your private setup environment if you need to provision an administrator. Use an email that has yet to be registered. Ordinary travellers can register through the website.

### Move existing records

Set both `MONGODB_URI` and `SUPABASE_DATABASE_URL` and run `npm run db:import`. This copies supported records, including accounts, trips, listings, requests, messages and reviews, into Supabase with their original IDs. Use an empty target when migrating an existing site. The import reuses the existing schema when present and preserves records from earlier runs. Keep both connection strings out of Git and build output.

## What to test

- **Planner.** Choose a country and city once. Generate activities with **Generate itinerary**, save to My Trips separately, or choose companion mode to find matching travellers and publish a listing. Open itinerary stops for Google Maps directions and use the accommodation links to check availability and reserve on Booking.com.
- **Community.** Publish a listing with one account and open **Community** with a second account. Send a request. The listing owner can act on it under **My account → Companion requests**. A rejected request starts a one-day cooldown for that traveller and listing. Accepted travellers can message privately and open a shared planning workflow.
- **Reviews.** Select a country and, optionally, enter a city, hotel, restaurant, attraction or other named place. Read community reviews or sign in to leave your own. Public reviews and private rankings in My Trips are separate.

Run backend tests and the production build with `npm test` and `npm run build`. To include the legacy MongoDB integration tests, set `TRIPCRAFT_TEST_MONGODB_URI` to a local test server before running the suite.

## Deploy to Netlify

1. Push the repository to GitHub. In Netlify, import that repository and choose its production branch. `netlify.toml` builds the React app into `dist` and routes `/api/*` to the Express function.
2. Run `npm run db:setup` once through a private environment configured with the Supabase pooler URI. Netlify checks the schema at runtime and uses the existing Supabase project.
3. Set the following variables in Netlify's environment settings. On plans with scoped variables, put database settings, the Workers AI configuration and the Places key in **Functions**, and put the Maps Embed key in **Builds**. Use the default scope on plans without scope controls. Restrict the Maps Embed key's HTTP referrers to the site and any approved local origins.

| Variable | What it enables |
| --- | --- |
| `SUPABASE_DATABASE_URL` | Private Supabase PostgreSQL transaction pooler URI |
| `SUPABASE_DATABASE_CA` | Supabase CA certificate in PEM format for pooler TLS verification when needed |
| `CLOUDFLARE_AI_WORKER_URL` | HTTPS URL of the Tripper Workers AI bridge |
| `CLOUDFLARE_AI_WORKER_SECRET` | Private secret shared with the Worker |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID for the alternative direct REST integration |
| `CLOUDFLARE_AI_TOKEN` | Account-scoped Workers AI token for direct REST access |
| `CLOUDFLARE_AI_MODEL` | Optional Workers AI model override |
| `GOOGLE_PLACES_API_KEY` | Server-only Google Places API (New) for attractions, recommendations and hotels |
| `VITE_GOOGLE_MAPS_EMBED_KEY` | Public, referrer-restricted Google Maps Embed API key |
| `COOKIE_SECURE` | Set to `true` on Netlify HTTPS |

4. Deploy and verify `/api/health`, sign-in, the planner, the travel assistant and the two-account Community workflow. After changing a build-scope key, trigger a fresh deploy.

Cloudflare Workers AI runs server-side from the Netlify function. It needs no custom domain. For the Worker deployment commands, see the [Workers AI bridge guide](cloudflare/README.md). If you later buy or provide a domain, add it in Netlify first and publish Netlify's DNS records in the Cloudflare zone. Leave those records DNS-only during domain and certificate validation. [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Netlify Express functions](https://docs.netlify.com/build/frameworks/framework-setup-guides/express/)

Google Maps links can open directions without a key. Google Maps embeds and Places requests need the respective APIs enabled and keys in a Google Cloud project with billing configured. Booking.com handles availability, pricing and reservations.

See [photo credits](PHOTO-CREDITS.md) and the [project report](PROJECT-REPORT.md) for earlier implementation details.
