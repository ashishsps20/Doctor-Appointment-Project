# Doctor Appointment System · Implementation plan

## Current handoff

| Field | Current value |
| --- | --- |
| Last updated | 2026-12-27 |
| Completed | P00 and P01 implementation and regression checks |
| Active implementation | None. P01 changes are local and ready for review. |
| Next task | **P02.1** — pin the supported runtime and document local configuration |
| Blockers | None for P02.1. Both existing frontend lint suites need cleanup before enforcing a green CI gate. |
| Last verification | Nine backend integration tests passed against disposable MongoDB. Both production builds passed. See the P01 log for lint and release details. |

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

- [ ] **P02.1** Pin a supported Node release compatible with both Vite versions. Provide sample environment variable names, startup validation and an isolated local data set. Keep runtime credentials outside source control.
- [ ] **P02.2** Add Docker images and Compose for the API, both UIs, MySQL, MongoDB and Redis. Use a local MongoDB replica set for transaction tests. Add queue Redis and the worker when P07 lands.
- [ ] **P02.3** Run package-level clean installs, lint, tests and builds in GitHub Actions. Test the API against disposable data stores. Keep external calls mocked. Track new API contracts in OpenAPI as endpoints change.
- [ ] **P02.4 · Exit** Start from a clean checkout, complete a synthetic patient booking and view it as the doctor. Verify a failing regression test blocks the CI build.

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
