# Doctor Appointment System · Implementation plan

## Current handoff

| Field | Current value |
| --- | --- |
| Last updated | 2026-12-27 |
| Completed | P00, P01, P02.1, P02.2 Docker configuration and P02.3 CI configuration and local checks |
| Active implementation | P02.4 exit verification |
| Next task | **P02.4** — record the Docker and GitHub Actions results for this revision. |
| Blockers | Docker Engine/Compose and a WSL distribution are unavailable on this host. The workflow has not run on GitHub. |
| Last verification | Clean source snapshot on Node 22.14.0. Three npm ci installs, two UI builds, zero lint errors, nine backend tests and native booking persistence passed. See P02 verification. |

### How to resume and record progress

1. Read this handoff, the latest work log entry and the relevant phase. Check the current branch, `git status --short` and recent changes. Preserve unrelated work.
2. When implementation is requested, take the next open task whose dependencies are satisfied. Put its ID in **Active implementation**. If another contributor already started it, inspect their changes first.
3. Change `[ ]` to `[x]` only after verifying the result. Record the command or manual check, outcome and evidence in the work log. If a check fails or is skipped, leave the task open and describe what remains.
4. Finish a phase only after its tasks and **Exit** check pass. If a regression appears, reopen the affected item. Keep task IDs stable so older work log entries stay useful.
5. At phase completion, add a **file changes** Mermaid diagram under that phase. Give each changed file its own entry with its repository-relative path, change type and a short description. Check the entries against the phase diff and any new files. Keep earlier phases’ diagrams as a record.
6. Update **Current handoff** and append a work log entry in the same change. Include the next task ID, blocker or decision, and any uncommitted work. Keep secrets, tokens and patient data out of this file.

The checkboxes below are the progress record. The roadmap describes planned work. Deployment, spending, live data changes and real payments require the corresponding authorization when that work is undertaken.

## Architecture decisions

Keep JavaScript, React, Vite, Tailwind, Context, Axios and a single Express codebase. Extract shared functions for scheduling, cancellation, payments and access checks as those flows change. Run the API and the BullMQ worker as separate processes from the same repository. Keep Cloudinary, Gemini and Razorpay.

| Component | Owns |
| --- | --- |
| MySQL with Prisma | Accounts, roles, sessions, profiles, schedules, appointments, financial records, versioned booking rules and durable job requests |
| MongoDB with Mongoose | Conversations, messages, approved policy text and searchable policy chunks. Use Atlas Vector Search for semantic retrieval. |
| Redis | Shared public directory cache and rate limits. Give BullMQ a separate persistent Redis instance with eviction disabled. |
| Express | Authorization, domain rules, REST endpoints, Gemini tools and signed Razorpay webhook handling |
| Docker, GitHub Actions and Kubernetes | Reproducible local services, automated checks, deployment, load balancing and rollback |

Use one stable account ID across stores. MySQL decides refund eligibility. MongoDB policy text references the same policy version. A failed chat or search request must leave booking and payments usable.

### Target deployment

```mermaid
flowchart TD
    U["Patient and staff React apps"] --> I["HTTPS ingress"]
    R["Razorpay"] -->|Signed webhooks| I
    I --> S["Kubernetes Service"]
    S --> A["Express deployment · 2 replicas"]
    A --> M[("MySQL primary")]
    M -->|Replication exercise| D[("Read replica")]
    A --> C[("Redis cache")]
    A --> G["Gemini"]
    A --> V[("MongoDB Atlas · chat and policy search")]
    M -->|Pending jobs| W["Job dispatcher and BullMQ worker"]
    W <--> Q[("Persistent queue Redis")]
    W -->|Record outcomes| M
    W --> R
    W --> E["Email provider"]
    W --> V
```

### Decisions to settle before the affected release

| When | Working assumption | Decision needed |
| --- | --- | --- |
| P03 | Preserve existing IDs or a durable mapping, booked fees and original records | Verify clinic time zone, ambiguous dates, conflicting slots and payment history before converting records. |
| P04 | Start with 15-minute access tokens and a fixed seven-day session | Confirm same-site domains or per-app API proxies for both frontends. Test patient and staff sessions in one browser. |
| P05 | Keep 30-minute slots, booking before payment, a 60-day horizon and one hour of notice | Confirm default shifts, clinic time zone and handling of appointments affected by leave. |
| P08 | Propose a full refund for doctor cancellations and eligible patient cancellations | Approve the patient cutoff, late cancellation, rescheduling and cash rules before enabling automatic refunds. |
| P09 | Save private history for signed-in patients. Guest chat stays temporary. | Approve retention, deletion and the policy documents that the assistant may cite. |
| P11 | Approximately USD 100 in AWS credit for a demonstration | Verify eligibility, balance, expiry, region, cost estimate and teardown date before provisioning. |

## P00 · Repository review and planning

- [x] **P00.1** Review both React apps, Express routes, controllers, middleware, models, package scripts and integration configuration.
- [x] **P00.2** Record the confirmed JavaScript, MySQL, MongoDB and Redis choices and sequence the work.

At the reviewed revision there are 26 routed API operations and three Mongoose models. The patient app builds seven days of slots in the browser. Booking writes appointments and doctor slot data separately. Doctor cancellation only flips a flag. Payment verification accepts a newly created order. Login uses non-expiring browser tokens, and the admin token contains credentials. The chat widget displays session history but sends only the latest turn. The backend test script is a placeholder.

Start with [userController.js](backend/controllers/userController.js), [adminController.js](backend/controllers/adminController.js), [doctorControllers.js](backend/controllers/doctorControllers.js), [authentication middleware](backend/middlewares), [patient booking](frontend/src/pages/Appointment.jsx), [checkout](frontend/src/pages/MyAppointments.jsx), [staff app](admin/src/App.jsx) and [chat controller](backend/controllers/chatbotController.js).

## P01 · Protect current users and establish regression tests

- [x] **P01.1** Record Node/npm versions and run the existing lint and build scripts in `frontend/` and `admin/`. Set up Vitest and Supertest in `backend/` with isolated fixtures. Reproduce an unpaid order being accepted and missing role or ownership checks. Stub external services.
- [x] **P01.2** Remove credentials from admin JWTs and sensitive console output from both apps. Enforce expiry, explicit roles and authenticated ownership. Plan the credential rotation and legacy token invalidation with the release. Validate inputs, authenticate before processing uploads and limit image size and type.
- [x] **P01.3** Verify checkout signatures against server-stored order details. Require matching owner, appointment, currency, amount and captured payment. Reject `created` and mismatched orders. Flag questionable historical payment records for reconciliation.
- [x] **P01.4** Protect the current MongoDB booking path against concurrent writes. Share cancellation logic across patient, doctor and admin routes. Prevent cancellation and completion from both succeeding. Correct patient counts, stale directory cache entries and misleading cash or earnings labels.
- [x] **P01.5 · Exit** Tests prove that an unpaid order stays unpaid, unauthorized requests fail, one of two competing bookings succeeds and all three roles release eligible slots consistently. Record frontend build and lint results.

### P01 file changes

Each box shows the repository path, whether P01 added or edited the file, and what changed.

```mermaid
flowchart TB
    subgraph G0["Authentication and uploads"]
        direction TB
        F1["backend/middlewares/access.js<br/>Added · Issue 15-minute role tokens and verify caller identity."]
        F2["backend/middlewares/authUser.js<br/>Edited · Require the patient role on patient routes."]
        F3["backend/middlewares/authDoctor.js<br/>Edited · Require the doctor role on doctor routes."]
        F4["backend/middlewares/authAdmin.js<br/>Edited · Require the admin role without embedding credentials."]
        F5["backend/middlewares/multer.js<br/>Edited · Limit image uploads to 5 MB and check file signatures."]
        F6["backend/routes/userRoute.js<br/>Edited · Authenticate the patient before parsing a profile upload."]
        F1 ~~~ F2 ~~~ F3 ~~~ F4 ~~~ F5 ~~~ F6
    end
    subgraph G1["Booking and payments"]
        direction TB
        F7["backend/controllers/booking.js<br/>Added · Reserve or release slots in a MongoDB transaction and check ownership."]
        F8["backend/controllers/checkout.js<br/>Added · Bind orders to appointments and verify signatures and captured payments."]
        F9["backend/models/appointmentModel.js<br/>Edited · Store the order ID, amount, currency and verified payment ID."]
        F10["backend/config/directory.js<br/>Added · Invalidate the shared doctor directory cache after writes."]
        F11["backend/controllers/userController.js<br/>Edited · Use authenticated patient IDs and delegate booking, cancellation and checkout."]
        F12["backend/controllers/doctorControllers.js<br/>Edited · Guard completion, share cancellation and correct patient counts and earnings."]
        F13["backend/controllers/adminController.js<br/>Edited · Issue scoped admin tokens, share cancellation and refresh the directory after adding a doctor."]
        F7 ~~~ F8 ~~~ F9 ~~~ F10 ~~~ F11 ~~~ F12 ~~~ F13
    end
    subgraph G2["Patient app"]
        direction TB
        F14["frontend/src/main.jsx<br/>Edited · Clear the rejected session and return the patient to login on a matching 401."]
        F15["frontend/src/pages/Appointment.jsx<br/>Edited · Match both clock formats and clear the chosen time when the date changes."]
        F16["frontend/src/pages/MyAppointments.jsx<br/>Edited · Show legacy payments under review and remove sensitive console output."]
        F17["frontend/src/pages/Myprofile.jsx<br/>Edited · Log only the profile update error message."]
        F14 ~~~ F15 ~~~ F16 ~~~ F17
    end
    subgraph G3["Staff app"]
        direction TB
        F18["admin/src/main.jsx<br/>Edited · Clear the rejected staff token and reopen login."]
        F19["admin/src/pages/Login.jsx<br/>Edited · Remove doctor token logging."]
        F20["admin/src/pages/Admin/AddDoctor.jsx<br/>Edited · Remove form logging that included the new doctor's password."]
        F21["admin/src/pages/Doctor/DoctorAppointments.jsx<br/>Edited · Distinguish verified online payments, pending payments and legacy records."]
        F22["admin/src/pages/Doctor/DoctorProfile.jsx<br/>Edited · Remove raw request-error logging."]
        F23["admin/src/context/AdminContext.jsx<br/>Edited · Remove appointment and dashboard data from console output."]
        F24["admin/src/context/DoctorContext.jsx<br/>Edited · Remove patient and profile data logs and log only error messages."]
        F18 ~~~ F19 ~~~ F20 ~~~ F21 ~~~ F22 ~~~ F23 ~~~ F24
    end
    subgraph G4["Tests and handoff"]
        direction TB
        F25["backend/tests/stabilization.test.js<br/>Added · Exercise real routes against a disposable MongoDB replica set in nine tests."]
        F26["backend/package.json<br/>Edited · Add the Vitest command and test dependencies."]
        F27["backend/package-lock.json<br/>Edited · Pin the resolved test dependencies."]
        F28["IMPLEMENTATION_PLAN.md<br/>Edited · Record P01 progress, verification results and release instructions."]
        F25 ~~~ F26 ~~~ F27 ~~~ F28
    end
```

### P01 release notes

Before rolling out P01, confirm that the target MongoDB deployment supports replica-set transactions. Coordinate deployment across API instances, rotate the administrator password and JWT signing secret, and require all three roles to sign in again. Store secrets in deployment configuration. CORS and refresh-cookie migration are scheduled for P04.

Existing paid flags without a verified checkout payment ID require reconciliation against Razorpay or confirmed cash records. New checkout orders are bound to the appointment before the browser receives them. Reconcile legacy in-flight orders separately before accepting another charge. The callback-based flow still requires operational reconciliation if a patient closes the browser. P06 adds signed webhook delivery.

Run `npm test` in `backend/` for the P01 suite. The first run downloads a MongoDB test binary. Tests create and remove their own local replica set with synthetic records and mock provider calls.

## P02 · Reproducible development and continuous integration

- [x] **P02.1** Pin a supported Node release compatible with both Vite versions. Provide sample environment variable names, startup validation and an isolated local data set. Keep runtime credentials outside source control.
- [x] **P02.2** Add Dockerfiles for the API and both UIs. Define the MongoDB replica set, Redis, optional MySQL, health checks and volumes in Compose. Queue Redis and the worker are scheduled for P07.
- [x] **P02.3** Configure GitHub Actions for clean installs, UI lint and builds, isolated backend tests and the Compose smoke test. Verify the package commands locally and document the new API contracts in OpenAPI.
- [ ] **P02.4 · Exit** Verify the phase end to end.
  - [x] From a clean source snapshot, book as a synthetic patient, view the appointment as the doctor and verify it survives an API restart.
  - [x] Verify locally that the CI test command returns exit code 1 for a deliberate failure and passes all nine real tests after removing the probe.
  - [ ] Record a GitHub Actions run that builds the images, starts healthy services, checks both UI routes and verifies the booking survives container recreation.
  - [ ] Confirm on a hosted run that a failing regression blocks the dependent Compose job.

### P02 verification

Clean source snapshot of revision `8db52d4` with P02 changes and no existing packages or environment files. All three package-level clean installs passed. Both production builds passed. Patient lint reported eight warnings and staff lint six, with zero errors. An intentional failing assertion returned exit code 1 through the CI test command. After removing the probe, all nine real backend tests passed.

The native smoke check verified missing configuration, two seed runs, patient and doctor login, booking visibility and persistence across an API restart using a disposable MongoDB replica set. Redis was unavailable for this run. The Compose, workflow and OpenAPI YAML files parsed locally. The image builds, Redis, optional MySQL, UI deep links, volume persistence after container recreation and hosted Actions execution still require the Compose CI job. Keep the corresponding tasks open until that evidence is available.

### P02 file changes

```mermaid
flowchart TB
    subgraph G0["Setup and automation"]
        direction TB
        F1[".github/workflows/ci.yml<br/>Check packages and exercise the Compose stack after checkout."]
        F2[".gitignore<br/>Exclude generated local credentials."]
        F3[".nvmrc<br/>Pin the local and CI Node version."]
        F4["IMPLEMENTATION_PLAN.md<br/>Record P02 verification and remaining runner checks."]
        F5["README.md<br/>Document setup, fixtures, persistence and checks."]
        F6["compose.yaml<br/>Define the replica set, cache, optional MySQL, API, UIs and persistent volumes."]
        F7["docs/openapi.yaml<br/>Describe readiness and the AI responses for missing configuration."]
        F8["scripts/init-local.mjs<br/>Generate local credentials once without overwriting existing settings."]
        F1 ~~~ F2 ~~~ F3 ~~~ F4 ~~~ F5 ~~~ F6 ~~~ F7 ~~~ F8
    end
    subgraph G1["admin"]
        direction TB
        F9["admin/.dockerignore<br/>Exclude local credentials, dependencies and build output from image contexts."]
        F10["admin/.env.example<br/>List configuration for this package."]
        F11["admin/Dockerfile<br/>Build and serve the Vite app with SPA routing."]
        F12["admin/package-lock.json<br/>Record the runtime constraint in the lockfile."]
        F13["admin/package.json<br/>Declare the Node version."]
        F14["admin/src/App.jsx<br/>Remove unused React imports."]
        F15["admin/src/components/FullLogo.jsx<br/>Remove unused React imports."]
        F16["admin/src/components/Logo.jsx<br/>Remove unused React imports."]
        F17["admin/src/components/Navbar.jsx<br/>Remove unused React imports and the unused assets import."]
        F18["admin/src/components/Sidebar.jsx<br/>Remove unused React imports."]
        F19["admin/src/context/AdminContext.js<br/>Export the context for component consumers."]
        F20["admin/src/context/AdminContext.jsx<br/>Move the provider into its own module."]
        F21["admin/src/context/AdminContextProvider.jsx<br/>Export the provider component separately."]
        F22["admin/src/context/AppContext.js<br/>Export the context for component consumers."]
        F23["admin/src/context/AppContext.jsx<br/>Move the provider into its own module."]
        F24["admin/src/context/AppContextProvider.jsx<br/>Export the provider component separately."]
        F25["admin/src/context/DoctorContext.js<br/>Export the context for component consumers."]
        F26["admin/src/context/DoctorContext.jsx<br/>Move the provider into its own module."]
        F27["admin/src/context/DoctorContextProvider.jsx<br/>Export the provider component separately."]
        F28["admin/src/main.jsx<br/>Import the relocated context providers."]
        F29["admin/src/pages/Admin/AddDoctor.jsx<br/>Remove unused React imports."]
        F30["admin/src/pages/Admin/AllApointments.jsx<br/>Remove unused React imports."]
        F31["admin/src/pages/Admin/Dashboard.jsx<br/>Remove unused React imports."]
        F32["admin/src/pages/Admin/DoctorsList.jsx<br/>Remove unused React imports."]
        F33["admin/src/pages/Doctor/DoctorAppointments.jsx<br/>Remove unused React imports."]
        F34["admin/src/pages/Doctor/DoctorDashboard.jsx<br/>Remove unused React imports and the unused state setter."]
        F35["admin/src/pages/Doctor/DoctorProfile.jsx<br/>Remove unused React imports."]
        F36["admin/src/pages/Login.jsx<br/>Remove unused React imports."]
        F9 ~~~ F10 ~~~ F11 ~~~ F12 ~~~ F13 ~~~ F14 ~~~ F15 ~~~ F16 ~~~ F17 ~~~ F18 ~~~ F19 ~~~ F20 ~~~ F21 ~~~ F22 ~~~ F23 ~~~ F24 ~~~ F25 ~~~ F26 ~~~ F27 ~~~ F28 ~~~ F29 ~~~ F30 ~~~ F31 ~~~ F32 ~~~ F33 ~~~ F34 ~~~ F35 ~~~ F36
    end
    subgraph G2["backend"]
        direction TB
        F37["backend/.dockerignore<br/>Exclude local credentials, dependencies and build output from image contexts."]
        F38["backend/.env.example<br/>List configuration for this package."]
        F39["backend/Dockerfile<br/>Build the API runtime image."]
        F40["backend/config/environment.js<br/>Check required settings and validate the port."]
        F41["backend/config/gemini.js<br/>Allow the API to start without a Gemini key."]
        F42["backend/config/mongoose.js<br/>Preserve URI options and select the configured database."]
        F43["backend/config/redis.js<br/>Connect explicitly during startup."]
        F44["backend/controllers/aiController.js<br/>Return 503 when the optional AI provider is unconfigured."]
        F45["backend/controllers/chatbotController.js<br/>Return 503 for chat when Gemini is unconfigured."]
        F46["backend/package-lock.json<br/>Record the runtime constraint in the lockfile."]
        F47["backend/package.json<br/>Declare the runtime and local fixture script."]
        F48["backend/scripts/seed-local.js<br/>Seed synthetic accounts in the isolated local database."]
        F49["backend/scripts/smoke-booking.js<br/>Book as a patient and verify the doctor can see the booking after restart."]
        F50["backend/server.js<br/>Validate settings, await the database, use system DNS and expose readiness."]
        F37 ~~~ F38 ~~~ F39 ~~~ F40 ~~~ F41 ~~~ F42 ~~~ F43 ~~~ F44 ~~~ F45 ~~~ F46 ~~~ F47 ~~~ F48 ~~~ F49 ~~~ F50
    end
    subgraph G3["frontend"]
        direction TB
        F51["frontend/.dockerignore<br/>Exclude local credentials, dependencies and build output from image contexts."]
        F52["frontend/.env.example<br/>List configuration for this package."]
        F53["frontend/Dockerfile<br/>Build and serve the Vite app with SPA routing."]
        F54["frontend/package-lock.json<br/>Record the runtime constraint in the lockfile."]
        F55["frontend/package.json<br/>Declare the Node version."]
        F56["frontend/src/components/Chatbot.jsx<br/>Remove unused catch and Markdown renderer arguments."]
        F57["frontend/src/components/Footer.jsx<br/>Wire footer navigation to React Router."]
        F58["frontend/src/components/RealatedDoctors.jsx<br/>Remove the unused list index."]
        F59["frontend/src/components/TopDoctors.jsx<br/>Remove the unused list index."]
        F60["frontend/src/pages/Doctor.jsx<br/>Remove the unused list index."]
        F61["frontend/src/pages/SymptomChecker.jsx<br/>Remove unused state and catch arguments."]
        F51 ~~~ F52 ~~~ F53 ~~~ F54 ~~~ F55 ~~~ F56 ~~~ F57 ~~~ F58 ~~~ F59 ~~~ F60 ~~~ F61
    end
```

## P03 · Model and migrate the core data

- [ ] **P03.1** Review an ER diagram and Prisma migrations for accounts, roles, patient and doctor profiles, normalized city and speciality, schedules, exceptions, appointments, active reservations, policy versions, payment attempts, cancellations and refunds. Add supporting tables alongside their feature phases.
- [ ] **P03.2** Store appointment start and end instants in UTC, weekly hours in clinic local time, money in integer minor units with currency and the agreed fee and policy version at booking. Index doctor/date and patient/date queries. Enforce a unique active reservation per doctor and slot.
- [ ] **P03.3** Build a repeatable importer with a dry run. Preserve password hashes, stable links and historical snapshots. Compare `slots_booked` with actual bookings. Report duplicate identities, ambiguous dates, conflicting slots and unverified payments for review.
- [ ] **P03.4** Switch core reads and writes together after a backup and restore rehearsal. Preserve existing UI contracts while migrating. Rehearse a write pause, final reconciliation and rollback on a copy. Retain original records through verification.
- [ ] **P03.5 · Exit** A second import creates zero duplicates. Compare counts, IDs, active slots and verified payment totals. Exercise all three roles and restore the backup in isolation. Document unresolved differences before any live cutover.

## P04 · Secure login and account recovery

- [ ] **P04.1** Store per-device sessions and hashed refresh token history in MySQL. Rotate tokens atomically, detect reuse, revoke affected sessions and check revocation on protected requests. Support current-device and all-device logout.
- [ ] **P04.2** Move both React apps to Secure, HttpOnly cookies, an appropriate SameSite setting, explicit allowed origins and CSRF checks. Restore identity on reload, coordinate refresh across requests and tabs, and retry an expired request once. Remove legacy token handling.
- [ ] **P04.3** Add shared Redis rate limits to login, recovery and public AI routes. Add expiring one-use email verification and password reset flows using a test mail provider. Connect delivery to P07.
- [ ] **P04.4 · Exit** Verify expiry, logout, password reset, role isolation and stolen-token reuse. Exercise simultaneous tabs and patient/staff logins in one browser. Confirm revoked access fails on another API instance during P10.

Reference guidance for [session cookies](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [refresh rotation](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14.2).

## P05 · Doctor availability and booking

- [ ] **P05.1** Add weekly shifts, full-day leave, blocked intervals and extra sessions to the doctor panel. Preserve the global availability switch. Show affected existing bookings and require an explicit resolution for each.
- [ ] **P05.2** Generate slots on the server for the requested range. Apply local hours, exceptions, minimum notice, booking horizon and occupied slots. Expose month navigation and clear any selected time when dates change.
- [ ] **P05.3** Share search by speciality, normalized city, fee and capped result count across the directory and assistant. Use stable doctor IDs, preserve legacy links and unify speciality values with the symptom checker. Cache public profile data and invalidate it after edits.
- [ ] **P05.4** Coordinate schedule changes and reservation writes in MySQL transactions. Recheck availability at commit. Release reservations on cancellation and atomically move them on eligible same-doctor reschedules. Preserve the original booking if the new slot is taken.
- [ ] **P05.5 · Exit** Test next-month and year-boundary bookings, closed days, overlapping leave, simultaneous leave and booking, reschedule conflicts and stale cached results. A race for one available slot yields exactly one active reservation.

## P06 · Reliable Razorpay payments

- [ ] **P06.1** Track payment attempts independently of appointment status. Save provider order and payment IDs, amount and currency. Reuse an applicable open order on retries and prevent duplicate collection. Record cash collection explicitly.
- [ ] **P06.2** Verify the webhook signature over the raw body before JSON parsing in [server.js](backend/server.js). Deduplicate event IDs durably. Route webhook and verified checkout/API results through one transaction that tolerates retries and out-of-order events.
- [ ] **P06.3** Show pending, paid and failed states in both apps. Reconcile missed confirmations through the provider API. Record captures arriving after cancellation for refund review while keeping the appointment cancelled.
- [ ] **P06.4 · Exit** In Razorpay test mode, close the browser after checkout, repeat an event and race it against the status check. Verify exactly one captured payment. Reject invalid signatures and mismatched amounts.

Use the provider's [checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) and [webhook](https://razorpay.com/docs/webhooks) contracts.

## P07 · BullMQ workers and notifications

- [ ] **P07.1** Run a JavaScript worker with persistent queue Redis and `noeviction`. Save pending job requests in the same MySQL transaction as the business change. Relay them to BullMQ with stable job IDs and retry-safe handlers.
- [ ] **P07.2** Send confirmation, cancellation, verification, reset and doctor-leave emails. Schedule reminders and check the latest appointment time and state before sending. Add payment reconciliation, bounded retries and a visible failed-job list.
- [ ] **P07.3 · Exit** Stop queue Redis during a booking, restore it and restart the worker. Verify the committed booking survives, pending jobs recover and a cancelled or rescheduled visit sends no obsolete reminder.

See [BullMQ production settings](https://docs.bullmq.io/guide/going-to-production).

## P08 · Cancellation and refunds

- [ ] **P08.1** Show refund eligibility and amount before cancellation using the booked policy version. Record actor, reason, time and decision. Commit cancellation, release of the reservation and any pending refund job together.
- [ ] **P08.2** Submit eligible refunds through the worker. Reuse the provider idempotency key on retries. Reconcile uncertain responses before retrying. Track pending, processed and failed outcomes through signed events or provider lookup. Handle late captures from P06.
- [ ] **P08.3** Display refund progress to patients and exceptions to admins. Calculate earnings from confirmed collections less processed refunds. Add pagination and database-side dashboard counts.
- [ ] **P08.4 · Exit** Verify unpaid, cutoff-boundary, doctor-initiated and already-cancelled cases, plus a worker failure after provider acceptance. A repeated request produces at most one intended refund.

## P09 · Context-aware assistant and policy retrieval

- [ ] **P09.1** Keep private conversations and ordered messages in MongoDB. Verify ownership on every operation. Support new, resume and delete, retain recent turns and selected doctor IDs, and clear browser state on logout. Apply the approved retention policy.
- [ ] **P09.2** Let Gemini request allowlisted, validated read-only JavaScript tools for doctor search, details, slots and the signed-in patient's appointments, payments and refunds. Derive identity from the session. Render verified doctor cards and booking links from tool results.
- [ ] **P09.3** Publish approved policy text with version, effective date and source. Start with direct lookup, then index chunks and embeddings with Atlas Vector Search. Reindex on changes and filter by applicable version. Cite matching text or give a clear fallback. Keep private chats out of the shared policy index.
- [ ] **P09.4 · Exit** Resume a chat, narrow results to two doctors in Pune, ask for the second doctor's next-month slots and check cancellation terms. Test missing policies, stale versions, malicious instructions, another patient's chat and an unavailable AI provider. Confirm ordinary booking still works.

References for [Gemini tools](https://ai.google.dev/gemini-api/docs/function-calling) and [MongoDB Vector Search](https://www.mongodb.com/docs/vector-search/).

## P10 · Kubernetes, replication and performance

- [ ] **P10.1** Use kind or Minikube locally. Deploy two API replicas and one worker with a Service, ingress, health probes, resource limits and runtime configuration. Keep database and queue data persistent. Demonstrate a rolling update and rollback.
- [ ] **P10.2** Exercise MySQL replication locally. Use the primary for booking, session and financial decisions. Test lag on reporting reads. Verify backup restoration separately. Check cache fallback and refresh behavior across API replicas.
- [ ] **P10.3** Run k6 with synthetic data. Compare one and two replicas, warm and cold cache, throughput, p95 latency and error rates. Use structured redacted logs and a small Prometheus/Grafana dashboard to observe API errors, queue failures and payment delays.
- [ ] **P10.4 · Exit** Race 100 requests for one available slot across replicas and verify one booking in MySQL. Restart an API pod during traffic and replay a payment event on the other replica. Save measured results and test conditions.

## P11 · AWS demonstration and continuous delivery

- [ ] **P11.1** Check AWS credit terms, regional pricing, storage, backups and network costs. Estimate the complete demo, configure budget alerts and set a teardown date. Use synthetic data and Razorpay test mode. Verify local memory requirements before choosing a server.
- [ ] **P11.2** Start with K3s on a budget-sized Lightsail host if it fits. Keep React apps on Vercel and test HTTPS, cookie routing and public webhook delivery. Keep databases and workers private. A single host demonstrates pod recovery. Use a temporary second node for a machine-loss exercise if budget allows.
- [ ] **P11.3** Have GitHub Actions publish tested API and worker images tagged by commit. Deploy the same image digest to staging, smoke-test login, booking and payment, and rehearse rollback. Record the deployed revision.
- [ ] **P11.4 · Exit** Record actual AWS spend and the demo results. Remove temporary resources at the agreed time, verify remaining billable items and update the architecture diagram, setup instructions and measured results.

Review [AWS credit eligibility](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/useconsolidatedbilling-credits.html), [Lightsail pricing](https://aws.amazon.com/lightsail/pricing/) and [budget alerts](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) before deployment.

## Future scope

Revisit variable appointment lengths, partial refunds, two-factor authentication, live notifications and long-chat summaries when usage warrants them. Consider separate AI deployment, autoscaling, managed EKS, infrastructure automation or sharding after measuring resource pressure and operating costs. These items sit outside P01–P11.

## Work log

Append one row per work session. Include a commit or PR reference when available.

| Date | Task | Result and verification | Next action or blocker |
| --- | --- | --- | --- |
| 2026-12-27 | P00.1–P00.2 | Reviewed tracked source at `e6483f5`, counted 26 route registrations, checked package scripts and recorded the user's confirmed database split. | P01.1 when implementation begins |
| 2026-12-27 | P01.1–P01.5 | Node 22.14.0, npm 10.9.2. Baseline code inspection identified payment and role defects. Post-fix `npm test` in backend passed 9 tests using Vitest, Supertest and a disposable MongoDB 7.0.24 replica set. Both `npm run build` commands passed. Before/after `npm run lint`: patient 13/12 errors and 8/8 warnings, staff 18/18 errors and 6/6 warnings. Provider interactions mocked. | P02.1. Review legacy payments, dependency audit findings and the P01 rollout notes before deployment. |
| 2026-12-27 | P02.1–P02.4 | Clean installs, frontend builds and lint, nine backend regressions, deliberate failure check and native booking/restart smoke passed. Dockerfiles and CI are ready for runner verification. | Verify container startup, persistence and the hosted workflow before closing P02. |
