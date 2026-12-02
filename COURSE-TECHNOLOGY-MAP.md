# TripCraft course technology map

| Topic | Demonstration location |
|---|---|
| HTML5 | `index.html`, semantic React markup, forms and tables |
| CSS3 | `src/styles.css`, responsive layouts and carousel transitions |
| JavaScript | `src/` interactions, itinerary and budget calculations |
| Bootstrap | Bootstrap 5 components and responsive grid |
| React | `src/App.jsx` and reusable page components |
| React Forms | `src/Account.jsx`, `src/Planner.jsx` controlled forms and validation |
| Node.js | `server/index.js`, async startup and database operations |
| Express.js | `server/app.js`, `server/routes.js`, middleware and REST APIs |
| JSON | Frontend requests and API responses |
| MongoDB | `server/models.js`, `server/setup.js`, Mongoose models |
| Security | `server/auth.js`, password hashing, server sessions, Helmet, rate limits, validation |
| Testing | `server/destinations.test.js` and `PROJECT-REPORT.md` |
| Hosting | `README.md`, `Dockerfile`, `compose.yaml` |
| PHP | `php-mysql-demo/api/trips.php` |
| MySQL | `php-mysql-demo/schema.sql` and PDO configuration |

PHP/MySQL is a separate classroom demonstration. The main application uses React + Node + Express + MongoDB.

## Travel intelligence additions

- `src/AdvancedTravel.jsx`: worldwide country search/comparison, AI travel chat interface, visa readiness checklist, country reviews, and multi-currency wallet UI.
- `server/feature-routes.js`: REST Countries lookup, Cloudflare Workers AI chat proxy, review CRUD/read endpoints, visa-readiness references, exchange-rate proxy, wallet expense endpoints, and itinerary optimization.
- `server/models.js`: `CountryReview` and `WalletExpense` MongoDB schemas and indexes.
- `src/Planner.jsx`: itinerary optimization action for mapped stop ordering and available curated-price alternatives.
- `server/app.js`: mounts `/api/features`.

External services: REST Countries (country reference data), Cloudflare Workers AI (optional AI chat; server-side credentials required), and open.er-api.com (exchange rates). Visa output is intentionally a readiness checklist and official-source reference, not an automated visa eligibility decision.
