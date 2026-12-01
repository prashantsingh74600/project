# Hostel Management System (HMS)

A full-stack project built from the *Software Engineering and Testing* lab record
(Experiments 1-7: problem statement, SRS, decision table, DFDs, UML class diagram).

## Live Display

View the deployed application: [Hostel Management System](https://hostel-management-system-0exr.onrender.com/#dashboard)

The free Render service may take about a minute to wake after inactivity. Its demo data can reset after restarts or redeploys.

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

### Free Render deployment (demo only)

`render.yaml` configures a native Node.js web service on Render's Free plan. It does not use Docker or require managing a server. The SQLite database is stored at `/tmp/hms.db` on the service's ephemeral filesystem.

**Important:** this is suitable only for testing or a disposable demo. Render Free web services spin down after 15 minutes without inbound traffic and lose local files when they spin down, restart, or redeploy. The database and all changes made in the UI can therefore disappear; when the service starts again, the seed command creates a fresh demo database. The service may also take about a minute to wake up. Do not use this configuration for records you need to keep. Render's Free Postgres database is not a drop-in fix for this app: the application currently uses SQLite, and Free Postgres expires after 30 days.

1. Push the repository to GitHub. Ensure `render.yaml`, `package.json`, `backend/`, and `frontend/` are at the repository root.
2. Sign in to Render and choose **New → Blueprint**.
3. Connect the GitHub account that has access to the repository, then select the repository and `main` branch.
4. Review the Blueprint. It should show one **Free** Node web service and no persistent disk. The app's temporary SQLite path is `/tmp/hms.db`.
5. Apply the Blueprint and watch the deploy logs. Render runs `npm ci --include=dev && npm run build` so the frontend bundler (`esbuild`, a development dependency) is installed even though `NODE_ENV=production`, then seeds a fresh SQLite database and starts the app.
6. When the service reports **Live**, open its `onrender.com` URL. The frontend and API are served by the same service.
7. Test the app, keeping in mind that data, password changes, and newly created users can be lost whenever the free service spins down or redeploys.

Render provides HTTPS on its service URL. For data that must survive, switch to a paid service with a persistent disk or migrate the application from SQLite to a managed database.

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
