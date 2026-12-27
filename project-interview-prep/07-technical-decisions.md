# 07 — Technical Decisions

---

## 1. MongoDB vs PostgreSQL

### Decision
MongoDB (document database) with Mongoose ODM.

### Reason
- Appointment data includes embedded user/doctor snapshots — a natural fit for MongoDB's flexible document model.
- Doctor `slots_booked` is a dynamic nested object (`{"3_10_2026": ["10:00 AM", "10:30 AM"]}`) that would require a separate table + joins in a relational database.
- No complex multi-table transactions needed (the app is mostly CRUD + snapshots).
- Schema flexibility allowed rapid iteration without migration scripts.
- MERN stack consistency — JavaScript/JSON end-to-end.

### Alternative
PostgreSQL with Prisma/Sequelize.

### Trade-off
- **Gained**: Schema flexibility, easy embedding/denormalization, faster prototyping, JSON-native storage.
- **Sacrificed**: ACID transactions for the booking flow (race condition risk), no JOIN support for complex cross-collection queries, weaker data integrity guarantees, no enforced relationships (foreign keys).

### If asked "Would you switch to PostgreSQL?"
> "For the current scale, MongoDB works well because of the embedded document pattern I use for appointment snapshots. But if I needed strong consistency for the booking flow — preventing double bookings — PostgreSQL's row-level locking and transactions would be a better fit. I'd also consider it if the query patterns became more relational, like generating reports across users, doctors, and appointments."

---

## 2. JWT vs Session-Based Authentication

### Decision
JWT (JSON Web Tokens) stored in localStorage on the frontend.

### Reason
- Stateless — no server-side session store needed. The backend can verify any token independently.
- Works well with REST APIs — token sent in headers, no cookies required.
- Supports multiple frontends (patient + admin) hitting the same backend.
- Simplifies horizontal scaling — any server instance can verify the token.

### Alternative
Express-session with Redis session store.

### Trade-off
- **Gained**: Statelessness (no session store), easy horizontal scaling, works across origins without cookie issues.
- **Sacrificed**: Token revocation (can't invalidate a single JWT without a blocklist), no built-in expiration in current implementation, localStorage is vulnerable to XSS.

### If asked "What about XSS and localStorage?"
> "Yes, storing JWTs in localStorage is vulnerable to XSS attacks — any script that executes on the page can read the token. A more secure approach would be httpOnly cookies with SameSite attribute, which are inaccessible to JavaScript. I chose localStorage for simplicity during development, but for production I'd switch to httpOnly cookies and add CSRF protection."

---

## 3. Redis (Upstash) vs In-Memory Caching (Node.js Map)

### Decision
External Redis (Upstash serverless Redis) for caching doctor listing.

### Reason
- **Survives server restarts**: Unlike a Node.js variable/Map, Redis data persists across deployments and crashes.
- **Shared across instances**: If the backend is scaled to multiple instances, all share the same cache. An in-memory cache would result in each instance having its own potentially stale copy.
- **Built-in TTL**: Redis natively supports `SETEX` for automatic expiration.
- **Managed service**: Upstash requires no infrastructure management.

### Alternative
`node-cache` or a simple JavaScript `Map` with TTL logic.

### Trade-off
- **Gained**: Persistence, shared cache across instances, automatic TTL, managed infrastructure.
- **Sacrificed**: Additional network hop on every cache read/write (latency), additional dependency, cost for managed service, complexity of Redis connection management.

### If asked "Isn't Redis overkill for a single server?"
> "For a single-server deployment, yes, node-cache would be simpler and faster (no network hop). I chose Redis because it's a production-grade pattern — if we scale to multiple backend instances, the cache is automatically shared. It also lets me learn and demonstrate a real caching infrastructure pattern that interviewers recognize."

---

## 4. Google Gemini vs OpenAI GPT

### Decision
Google Gemini 3.5 Flash via `@google/genai` SDK.

### Reason
- **Free tier**: Gemini Flash offers a generous free tier for prototyping and learning.
- **Speed**: The "Flash" variant is optimized for low-latency responses, suitable for real-time chat.
- **Good instruction following**: Follows constrained system prompts well (critical for symptom checker).
- **Google ecosystem**: Simpler SDK, less configuration overhead.

### Alternative
OpenAI GPT-4o-mini, Anthropic Claude, or a locally-hosted open-source model.

### Trade-off
- **Gained**: Free usage, fast responses, simple SDK, reliable instruction following.
- **Sacrificed**: Slightly less capable for complex reasoning than GPT-4, locked into Google's API reliability, rate limits on free tier.

---

## 5. Cloudinary vs AWS S3 + CloudFront

### Decision
Cloudinary for doctor/user profile image storage.

### Reason
- **All-in-one**: Upload, storage, transformation, and CDN delivery in a single service.
- **Simple SDK**: `cloudinary.uploader.upload()` handles everything — no separate S3 bucket configuration, IAM policies, or CloudFront distribution setup.
- **Free tier**: Sufficient for project scope (25 monthly transformations, 25GB storage).
- **Image optimization**: Automatic format conversion and compression.

### Alternative
AWS S3 + CloudFront, Firebase Storage, or local disk storage.

### Trade-off
- **Gained**: Simplicity (one SDK for upload + CDN), automatic image optimization, generous free tier, no infrastructure configuration.
- **Sacrificed**: Vendor lock-in, less control over CDN configuration, cost at scale.

---

## 6. Razorpay vs Stripe

### Decision
Razorpay for payment processing.

### Reason
- **India-focused**: Razorpay supports UPI, which is the dominant payment method in India. Stripe's UPI support came later.
- **INR native**: First-class support for Indian Rupee transactions.
- **Test mode**: Easy test mode with test API keys — no credit card needed for development.
- **Simpler integration for Indian developers**: Documentation and SDK designed for the Indian market.

### Alternative
Stripe, PayU, Cashfree, PhonePe Business.

### Trade-off
- **Gained**: UPI support, INR-native, test mode, Indian market-focused documentation.
- **Sacrificed**: International payment methods (Razorpay is weaker globally vs Stripe), fewer webhook/event options, less developer tooling compared to Stripe's CLI and testing infrastructure.

---

## 7. Separate Frontend Apps vs Monolithic SPA with Role-Based Routing

### Decision
Two separate React applications: one for patients (`frontend/`), one for admin/doctors (`admin/`).

### Reason
- **Security**: Admin components and routes are never shipped to patient browsers. There's no risk of a patient accessing admin UI by manipulating routes.
- **Independent deployment**: Patient app can be updated without affecting admin panel and vice versa.
- **Code splitting by role**: Each app only bundles what it needs — smaller bundle sizes.
- **Simpler routing**: No need for complex role-based route guards in a single app.

### Alternative
Single React app with role-based route protection (e.g., `<ProtectedRoute role="admin">`).

### Trade-off
- **Gained**: Security (code isolation), independent deployment, simpler routing per app.
- **Sacrificed**: Code duplication (components like Logo, theme toggle are duplicated), two separate build/deploy pipelines, two separate `package.json` files to maintain, shared components can't be easily reused.

---

## 8. Data Snapshots vs References (Appointment Design)

### Decision
Appointment documents embed full copies of user and doctor data at booking time.

### Reason
- **Historical accuracy**: If a doctor changes their fee from ₹500 to ₹700 after a booking, the appointment should still show ₹500 because that's what the patient agreed to.
- **Query performance**: No need for `populate()` or joins to display appointment details. All data is in one document.
- **Data integrity**: Even if a doctor or user is deleted, the appointment record remains complete.

### Alternative
Store only `userId` and `docId` as ObjectId references and use `populate()`.

### Trade-off
- **Gained**: Historical accuracy, faster reads (no joins), resilient to deletions/updates.
- **Sacrificed**: Increased document size (each appointment is much larger), data inconsistency if you want to update appointment displays (e.g., doctor changed their photo), no automatic cascade of updates.

---

## 9. Context API vs Redux/Zustand for State Management

### Decision
React Context API for global state management.

### Reason
- **Built-in**: No additional dependency needed.
- **Sufficient complexity**: The state is relatively simple — doctor list, user token, user data, theme preference.
- **Familiar pattern**: Provider + useContext is straightforward for small-to-medium apps.

### Alternative
Redux Toolkit, Zustand, Jotai.

### Trade-off
- **Gained**: Zero dependency, simpler setup, no boilerplate reducers/actions.
- **Sacrificed**: Every context value change re-renders ALL consumers (no selector optimization), no middleware support (thunks, sagas), no devtools for time-travel debugging.

### If asked "Why not Redux?"
> "The app's state is relatively simple — a doctor list, user profile, and auth token. Context API handles this without the boilerplate of Redux actions, reducers, and store configuration. If the app grew to have complex state interactions — like optimistic updates, undo/redo, or synchronized state across many components — I'd migrate to Zustand for its selector-based re-render optimization."

---

## 10. Tailwind CSS vs Vanilla CSS / Component Libraries

### Decision
Tailwind CSS 4 for styling both frontend apps.

### Reason
- **Rapid development**: Utility classes inline with JSX — no context-switching to CSS files.
- **Consistent design system**: Built-in spacing, color, typography scales.
- **Responsive**: Mobile-first responsive prefixes (`sm:`, `md:`, `lg:`).
- **Dark mode**: CSS custom properties (`var(--app-surface)`, `var(--app-ink)`) combined with Tailwind for theme switching.

### Alternative
Bootstrap, Material UI, vanilla CSS, Chakra UI.

### Trade-off
- **Gained**: Speed of development, consistent spacing/sizing, responsive design out of the box, small production bundle (purges unused classes).
- **Sacrificed**: Verbose JSX (long className strings), learning curve for utility-first approach, harder to read at a glance compared to semantic class names.
