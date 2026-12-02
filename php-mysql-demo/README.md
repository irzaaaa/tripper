# Optional PHP + MySQL classroom backend

The main TripCraft application uses React + Node.js + Express + MongoDB, matching the weekly lab sequence. The course synopsis also mentions PHP + MySQL; this folder provides a separate, runnable PHP/PDO + MySQL demonstration so both backend approaches can be shown without mixing two server runtimes into one API.

## Run with XAMPP

1. Start Apache and MySQL in XAMPP.
2. Open phpMyAdmin and import `schema.sql`.
3. Copy this `php-mysql-demo` folder into `htdocs` (or configure a virtual host).
4. If your MySQL credentials differ from the defaults, set `DB_HOST`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` in the PHP environment or edit `api/config.php` for your local machine.
5. Open `http://localhost/php-mysql-demo/api/trips.php` to list saved demo trips.
6. Send a JSON `POST` request to the same endpoint to create a trip, for example:

```json
{
  "tripName": "Baku weekend",
  "destination": "Baku",
  "country": "Azerbaijan",
  "days": 3,
  "budget": 125000,
  "currency": "PKR"
}
```

This is a teaching adapter, not the production authentication path. The primary app's user authentication and protected admin routes remain in the Express/MongoDB backend. Do not expose the demo endpoint publicly without adding authentication, authorisation, CSRF protections where relevant, and production secrets management.
