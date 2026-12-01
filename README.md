# Hostel Management System (HMS)

A full-stack project built from the *Software Engineering and Testing* lab record
(Experiments 1-7: problem statement, SRS, decision table, DFDs, UML class diagram).

| Layer    | Tech                                                  | Where |
|----------|-------------------------------------------------------|-------|
| Frontend | React 19 SPA, bundled with esbuild                    | `frontend/` |
| Backend  | Node.js REST API, **no runtime dependencies**         | `backend/src/` |
| Database | SQLite (`node:sqlite`, built into Node 22.5+)         | `backend/db/schema.sql` |

## Run it

Requires **Node.js 22.13 or newer** (check with `node -v`; get the LTS from nodejs.org).
No `npm install` is needed to run: the built frontend is already in `frontend/dist`.
Run all commands from the folder that contains `package.json`.

```bash
npm run seed     # create the database with demo data
npm start        # http://localhost:3000
npm test         # 17 API tests (in-memory DB)
npm run reset    # wipe the database and re-seed demo data
npm install && npm run build   # only if you edit frontend/src (installs esbuild + react)
```

Demo logins: `admin@hms.edu / Admin@123`, `warden@hms.edu / Warden@123`,
`finance@hms.edu / Finance@123`, `student1@hms.edu / Student@123` (students 1-6; student6 has no room yet).
There is no public sign-up: Admin/Warden onboard students on **Residents**, Admin creates staff on **Staff & users**.

### Configuration
Copy `.env.example` to `.env` (optional). `PORT`, `HMS_JWT_SECRET`, `HMS_DB`, `NODE_ENV=production`, `HMS_LOG=1`.
In production mode the server refuses to start without a custom `HMS_JWT_SECRET`.

### Docker (optional)
```bash
docker build -t hms .
docker run -p 3000:3000 -e HMS_JWT_SECRET=$(openssl rand -hex 32) -e NODE_ENV=production -v hms:/data hms
```
(Production cookies are `Secure`, so put it behind HTTPS.)

### Managed Node.js deployment on Render

`render.yaml` configures a native Node.js web service; it does not use Docker or require managing a server. Render builds the frontend, starts the API, and attaches a persistent disk at `/var/data` for SQLite. The Blueprint uses a paid service plan because Render persistent disks are not available on free web services. SQLite is intended to run on one service instance.

1. Push the repository to GitHub. Ensure `render.yaml`, `package.json`, `backend/`, and `frontend/` are at the repository root.
2. In Render, choose **New → Blueprint**, connect the GitHub repository, and select the `main` branch.
3. Review the service and disk configuration in the Blueprint. Confirm the persistent disk is mounted at `/var/data`; the database path is `/var/data/hms.db`.
4. Apply the Blueprint. Render uses `npm ci && npm run build`, then seeds an empty database and starts the app with `npm start`.
5. Wait for the first deploy to finish, then open the Render service URL. The service serves both the frontend and API on the same origin; no GitHub Pages or cross-origin API configuration is needed.
6. Before public use, change the seeded demo account passwords. Render provides HTTPS for its service URL; configure it if you add a custom domain.

The database is retained on the persistent disk across deploys and restarts. The seed command is safe to run on subsequent starts: it skips seeding when users already exist.

### Troubleshooting
- `Could not read package.json`: you are one folder too high or low; `cd` into the folder that holds `package.json`.
- `needs Node.js 22.13 or newer`: update Node.
- `Port 3000 is already in use`: `PORT=3001 npm start` (PowerShell: `$env:PORT=3001; npm start`).
- `Invalid email or password`: only seeded or onboarded accounts exist; use a demo login above.

## How it maps to your lab experiments

| Experiment | Implementation |
|---|---|
| 1. Problem statement / stakeholders | Roles Admin, Warden, Finance, Student; each sees only its screens (RBAC enforced in the API) |
| 2. SRS FR-01 Room allocation | `allocateRoom()` in `domain.js`: atomic `BEGIN IMMEDIATE` transaction, checks `occupied < capacity`, eligibility, one bed per student, issues pass code |
| 2. SRS FR-02 Complaint lifecycle | `/api/tickets`: tracking ID, priority SLA (Critical 4h, High 24h, Medium 72h, Low 7d), breach flag, rating sign-off |
| 2. NFR-02 Security | scrypt password hashing, HS256 JWT in HttpOnly SameSite cookie, 24h expiry, login rate limit |
| 3. Decision table | `evaluateLeave()`: fees unpaid -> REJECTED; fees ok + consent + before 21:00 -> AUTO_APPROVED; otherwise warden review. Shown live on the Leave page |
| 4/5. DFD processes 1.0-5.0 | Auth, Rooms/Allocations, Billing, Tickets, Leave route modules; data stores D1-D5 are tables |
| 5. Level-2 (2.1-2.4) | Verify eligibility -> check availability -> allocate -> generate pass, all inside `allocateRoom()` |
| 6. UML classes | Student, RoomApplication, Warden (user role), Allocation, Room, AllocationPass (`pass_code`), User tables |
| 7. Risk table | Concurrent over-booking: transaction + UNIQUE `beds.student_id`; immutable `audit_log` (triggers block UPDATE/DELETE) |

## API summary (all under `/api`, JSON)

`POST /auth/login|logout`, `GET /auth/me` | `GET /dashboard` | `GET/POST /blocks`, `GET/POST/PATCH /rooms`,
`POST /allocations`, `/allocations/transfer`, `/allocations/checkout`, `GET /allocations/mine` |
`GET/POST /applications`, `POST /applications/:id/decision` | `GET/POST /residents` |
`GET/POST /invoices`, `POST /invoices/:id/pay`, `GET /payments`, `POST /billing/run-penalties` |
`GET/POST /tickets`, `PATCH /tickets/:id`, `POST /tickets/:id/feedback` |
`GET/POST /leave`, `POST /leave/:id/decision`, `GET /leave/rules` | `GET/POST /announcements` | `POST /auth/password` | admin: `GET /audit`, `GET/POST/PATCH /users`

## Known gaps vs. the SRS (honest list)

- **PostgreSQL**: the SRS names it, but no `pg` driver could be installed in the build environment, so SQLite is used.
  The schema is standard SQL; porting means swapping `db.js` for `pg`, `AUTOINCREMENT` -> `SERIAL`, `datetime('now')` -> `now()`,
  and `BEGIN IMMEDIATE` -> `SELECT ... FOR UPDATE` on the room row.
- **Payments are simulated.** Production must mark invoices paid only from a verified gateway webhook (Razorpay/Stripe).
- Self-service sign-up and forgot-password email are not included (an admin resets passwords).
- Not built: MFA/SSO, biometric/RFID gates, SMS/email, SOS button, offline roll-call sync, mess/meal tracking, asset inventory.
- scrypt is used instead of bcrypt/argon2 (built into Node, equally acceptable); set `HMS_JWT_SECRET` and `NODE_ENV=production` (adds `Secure` cookie, needs HTTPS) when deploying.
