# 00 — Quick Revision Sheet (Read 10–15 Minutes Before Interview)

---

## One-Line Description
Full-stack MERN doctor appointment system with AI-powered symptom checker and medical chatbot using Google Gemini, Razorpay payments, and Redis caching.

---

## 30-Second Explanation
> "I built a full-stack Doctor Appointment System with the MERN stack. Patients browse doctors, book time slots, and pay via Razorpay. The AI Symptom Checker uses Google Gemini to predict which specialist to visit. The AI Chatbot has live database context — it injects all doctor records into Gemini's prompt so it only recommends real, available doctors with clickable booking links. Three roles: Patient, Doctor, Admin. Redis caches the doctor listing with manual invalidation."

---

## Architecture (Draw This)
```
Patient Frontend (React/Vite/Vercel)  ──┐
                                         ├── REST API + JWT ──→ Express Backend (Render)
Admin Dashboard (React/Vite/Vercel)  ───┘          │
                                                    ├── MongoDB Atlas (users, doctors, appointments)
                                                    ├── Redis / Upstash (doctor list cache, 1hr TTL)
                                                    ├── Cloudinary (profile images)
                                                    ├── Razorpay (payments)
                                                    └── Google Gemini (AI symptom checker + chatbot)
```

---

## Tech Stack + Reasons

| Tech | Why |
|---|---|
| React + Vite | Component-based, fast HMR, Vite faster than CRA |
| Node/Express | JS full-stack consistency, async I/O for API-heavy app |
| MongoDB | Flexible schema for embedded snapshots + dynamic slots_booked object |
| Redis (Upstash) | Survives restarts, shared across instances, built-in TTL |
| JWT | Stateless auth, no session store, horizontal scaling friendly |
| bcrypt (salt=10) | Adaptive hashing, brute-force resistant |
| Cloudinary | Upload + CDN + optimization in one service, free tier |
| Razorpay | UPI support, INR native, Indian market |
| Gemini Flash | Free tier, fast, good instruction following |
| Tailwind CSS | Rapid utility-first styling |

---

## 5 Most Important Features

1. **Appointment Booking** — Slot generation (30min, 7 days, skip lunch 1-5PM), availability checking, data snapshots
2. **AI Symptom Checker** — Constrained prompt → Gemini → one of 7 specialties → navigate to filtered doctors
3. **AI Medical Chatbot** — Inject ALL doctors as JSON into prompt → Markdown links → react-markdown with custom `a` handler → React Router navigation
4. **Razorpay Payment** — Create order (amount in paise, receipt=appointmentId) → checkout popup → verify → update payment status
5. **Redis Caching** — `all_doctors` key, 1hr TTL, explicit DEL on availability change

---

## 5 Most Important Technical Decisions

1. **MongoDB over PostgreSQL** — Embedded snapshots + dynamic slots_booked. Trade: no ACID transactions → race condition risk
2. **JWT over sessions** — Stateless, no session store. Trade: can't revoke tokens, no expiration currently
3. **Data snapshots in appointments** — Historical accuracy (fee changes). Trade: larger documents
4. **Redis (external) over in-memory cache** — Shared across instances. Trade: network latency
5. **Two separate frontend apps** — Code isolation for security. Trade: component duplication

---

## 3 Hardest Problems

1. **Grounding AI chatbot** — Inject live doctor JSON into Gemini prompt → prevents hallucinations. Trade: DB query per message.
2. **Actionable chatbot output** — Prompt-engineer Markdown links → react-markdown custom handler → React Router + auth check.
3. **Slot booking race condition** — Read-check-write isn't atomic. FIX: MongoDB atomic `$push` with `$nin`.

---

## Database Design
- **3 collections**: users, doctors, appointments
- **Key decision**: Appointments embed FULL snapshots of user + doctor data (denormalization for historical accuracy)
- **`slots_booked`**: Dynamic object on doctor doc → `{"d_m_yyyy": ["10:00 AM"]}`; `minimize: false` prevents Mongoose stripping empty `{}`
- **Missing indexes**: No index on `appointment.userId` or `appointment.docId` → full collection scans
- **Bug**: `slots_booked` grows forever (no cleanup of past dates)

---

## Authentication
- 3 JWT middleware: `authUser` (userId), `authAdmin` (email+password string), `authDoctor` (docId)
- Admin JWT payload = raw string concatenation (not JSON object)
- `authUser` sets BOTH `req.body.userId` and `req.userId` (fix for GET requests)
- ⚠️ No token expiration, no refresh tokens, stored in localStorage (XSS risk)

---

## Important APIs

| Endpoint | What it does |
|---|---|
| `POST /api/user/book-appointment` | Slot check → snapshot → save appointment → update doctor slots |
| `POST /api/ai/predict-specialist` | Symptoms → Gemini (constrained) → specialty name |
| `POST /api/chat/ask` | Fetch ALL doctors → inject into prompt → Gemini → Markdown response |
| `POST /api/user/payment-razorpay` | Create Razorpay order (receipt = appointmentId) |
| `GET /api/doctor/list` | Redis cache check → MongoDB fallback → cache result |

---

## Biggest Limitations
1. **Doctor login is BROKEN** — `!isMatch` generates token (inverted logic in `loginDoctor`)
2. **Race condition** — Two users can book the same slot simultaneously
3. **Redis cache bug** — DB query runs BEFORE cache check (always hits MongoDB)
4. **Payment verification** — Accepts `'created'` status (testing shortcut, production risk)
5. **No JWT expiration** — Tokens valid forever
6. **No pagination** — All lists return ALL records
7. **Dashboard** — `find({})` on 3 collections for counts (should use `countDocuments()`)

---

## Scalability Approach (If Asked)
1. Add indexes (`userId`, `docId` on appointments)
2. Fix Redis cache order
3. Pagination on all list endpoints
4. `countDocuments()` for dashboard
5. Cache chatbot doctor data
6. Rate limiting on AI endpoints
7. Horizontal scaling (multiple instances + load balancer)
8. MongoDB read replicas
9. Queue AI requests (BullMQ)
10. Atomic slot booking (MongoDB `$push` + `$nin`)

---

## 10 Most Likely Questions

1. "Tell me about your project" → 30-sec explanation above
2. "How does the AI chatbot work?" → DB context injection + Markdown links + react-markdown custom handler
3. "How do you prevent double booking?" → Currently DON'T (race condition). FIX: atomic MongoDB update
4. "Why MongoDB?" → Embedded snapshots, dynamic slots_booked, schema flexibility
5. "How does authentication work?" → 3 JWT middleware, stateless, role-based
6. "What's the payment flow?" → Create order (receipt trick) → Razorpay popup → verify → update DB
7. "How does Redis caching work?" → Cache on miss (1hr TTL), DEL on availability change
8. "What would you improve?" → Fix login bug, JWT expiry, atomic slots, pagination, rate limiting
9. "What security issues exist?" → No token expiry, localStorage XSS, no rate limits, open CORS, no file validation
10. "How would you scale this?" → Indexes, cache fix, pagination, countDocuments, horizontal scaling, read replicas

---

## Things I Must NOT Forget

- ⚠️ **Doctor login bug** — `!isMatch` is inverted. Be ready to explain this if asked about bugs.
- ⚠️ **Redis cache order bug** — DB query before cache check. Mention you'd fix the ordering.
- ⚠️ **`minimize: false`** — Know why it's needed (empty object preservation for slots_booked).
- ⚠️ **Razorpay `receipt` trick** — Setting receipt to appointmentId for linking orders to appointments.
- ⚠️ **Race condition** — Explain the problem AND the fix (atomic `$push` + `$nin`).
- ⚠️ **Admin JWT** is a concatenated string, NOT a JSON object with fields.
- ⚠️ **Chatbot is stateless** on the backend — no conversation history sent to Gemini.
- ⚠️ **Two image upload methods** — data URI (admin) vs stream (user profile) — inconsistency.
- ⚠️ **`experience` is String**, not Number — can't sort numerically.
- ⚠️ **`slotDate` format** is `d_m_yyyy` — non-standard, prevents date-range queries.
