# Supabase database setup

Tripper keeps its data and authorization rules in the Express backend. The browser uses the same API and session cookies when the database is switched to Supabase. The private `tripper.documents` table stores existing record IDs and shapes as JSONB so accounts, trips, listings, requests and reviews can move without reassigning identities. Postgres indexes enforce the same unique keys previously enforced by MongoDB.

## Configure a new project

1. In your Supabase project, open **Connect** and choose **Transaction pooler**. Copy the PostgreSQL URI and substitute the database password. A project URL or API key cannot replace this connection URI.
2. Store it as `SUPABASE_DATABASE_URL` in the server environment or your ignored local `.env`. Use the same environment variable for the Netlify function. Add `SUPABASE_DATABASE_CA` if your connection requires a private root certificate. Keep the database credentials in the server environment.
3. Run `npm ci` and `npm run db:setup` once to create the private schema and seed the destination list. To provision an administrator, also set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` before running this command.
4. Run `npm run dev` locally or deploy the Netlify site. The function verifies that the schema exists on startup. The migration can also be applied through the Supabase SQL editor, followed by `npm run db:setup` to seed the catalogue.

The function uses a small connection pool and unnamed statements in transaction mode. Verification uses standard certificate validation for hosted connections. [Supabase serverless connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres/serverless-drivers)

## Import an existing MongoDB database

Use a local terminal that can reach both databases. Set `MONGODB_URI` for the source and `SUPABASE_DATABASE_URL` for the target, then run these commands:

```powershell
npm run db:import
npm run db:setup
```

Run the import before seeding a fresh Supabase project. The command reads the existing MongoDB collections without modifying them and copies original IDs, password hashes, listing and request state, reviews, wallet entries, and other user data. It skips expired sessions. Re-running the import skips document IDs that already exist. A conflicting unique field under a different ID is reported instead of overwriting either account. Pause writes to the old app during the final import to prevent changes after the copy.

Production requires `SUPABASE_DATABASE_URL`. Local development can still use MongoDB by leaving that variable unset. Keep the database URLs and any certificate contents out of Git and the frontend build.
