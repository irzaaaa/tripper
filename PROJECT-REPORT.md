# TripCraft project report

## System overview

TripCraft helps travellers find a destination, choose dates and interests, create a schedule, and see whether the trip fits their budget. The application starts with 21 curated destinations across Pakistan, Azerbaijan, the UAE and Malaysia and uses estimated prices in PKR. It supports planning, accounts, and destination administration. Actual bookings and payments are outside the project scope.

## Design and implementation

| Layer | Implementation |
| --- | --- |
| Interface | React Router pages, controlled React forms, and Bootstrap components with responsive CSS |
| API | Express routes use JSON and GET, POST, PUT, and DELETE requests |
| Storage | MongoDB collections for users, sessions, destinations, saved trips, and seed status |
| Access control | Passwords are hashed with bcrypt. An HTTP-only cookie identifies a server-side session. Express checks trip ownership and admin permissions before protected operations. |

The destination query combines case-insensitive text matching with optional category and daily-cost filters. It searches destination names, regions, descriptions, categories, and activity names. The admin dashboard edits the catalog and its group of suggested activities. Saved trips retain their destination information if an administrator later removes the destination.

The itinerary algorithm builds an inclusive list of travel dates, estimates room nights and per-person daily costs, then checks activities against the remaining group budget. It considers matching interests first and spreads distinct activities over the dates. Users can change activity names, costs, times, and days or add and remove activities. The calculator adds accommodation, food, transport, and activities, and subtracts that estimate from the trip budget whenever an input changes.

## Verification

The production build was tested in Chromium with both desktop and mobile viewports. API checks ran against MongoDB 8.0.37.

| Check | Result |
| --- | --- |
| Registration, login, profile and password changes | Passed |
| Destination text, category, and budget filters, including empty results | Passed |
| Date validation, preference-based generation, and group cost calculations | Passed |
| Activity editing, rescheduling, and live over-budget feedback | Passed |
| Draft recovery after registration and trip access checks | Passed |
| Trip creation, viewing, updating, and deletion | Passed |
| Admin-only destination creation, updates, and deletion | Passed |
| Session and database persistence after restart | Passed |
| Responsive navigation, forms, and admin dialogs | Passed |

## Screenshots

### Home and destination search

![TripCraft homepage with destination search and featured cards](docs/home.jpg)

### Itinerary and budget

![Three-day Hunza trip with estimated costs in PKR](docs/planner.png)

### Destination administration

![Admin table listing the starter destinations](docs/admin.png)


## Extended course features

The homepage now includes an automatic four-slide destination carousel. Each slide opens the dedicated destination detail route. The curated seed catalogue includes Hunza Valley, Karachi, Lahore, Islamabad, Skardu, Swat Valley, Naran and Kaghan, Murree, Neelum Valley, Gwadar, Chitral, Fairy Meadows, Mohenjo-daro, Taxila, Baku, Gabala, Dubai, Abu Dhabi, Kuala Lumpur, Langkawi and Penang.

The Travel Tools page includes country comparison with photos, a seasonal weather checker and a browser-saved packing checklist. A separate `php-mysql-demo` directory demonstrates PHP/PDO and MySQL without mixing it into the main Node/Express/MongoDB server.

The included `npm test` suite covers date-range validation, budget totals, destination catalogue normalization and itinerary generation.
