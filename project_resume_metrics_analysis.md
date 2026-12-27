# Project Resume Metrics Analysis

## 1. Real Measurable Results

| Metric | What to Measure | How to Measure | Status |
|---|---|---|---|
| **API Endpoints Developed** | Total number of RESTful endpoints serving the frontends. | Count exported routes in the Express app. | **Verified**: 24 endpoints. |
| **Authentication Roles** | Number of distinct access control roles managed by the system. | Count JWT verification middlewares. | **Verified**: 3 distinct roles (Patient, Doctor, Admin). |
| **Password Hashing Complexity** | The cost factor applied to bcrypt password hashing. | Inspect `bcrypt.genSalt()` arguments. | **Verified**: 10 salt rounds. |
| **AI API Resilience** | Maximum number of retry attempts on 429/503 errors. | Inspect retry loops in `aiController.js` and `chatbotController.js`. | **Verified**: 3 retries with linear backoff (3s, 5s, 7s). |
| **Cache TTL** | The duration data is held in the Redis cache before expiration. | Inspect `redisClient.setEx()` arguments. | **Verified**: 3600 seconds (1 hour). |
| **Slot Generation Window** | Number of days into the future appointment slots are generated. | Inspect `getAvailableSlots()` loop condition. | **Verified**: 7 rolling days. |
| **API Latency (Cache vs DB)** | Response time of `/api/doctor/list` with a cache hit vs. a cache miss. | Use `curl` or Postman to measure TTFB (Time to First Byte). | **Requires measurement**. |
| **Concurrent Booking Capacity** | Maximum concurrent requests to `/api/user/book-appointment` before race conditions cause double-booking. | Load test with Apache JMeter or k6 targeting a single doctor slot. | **Requires measurement**. |
| **AI Chatbot Response Time** | End-to-end latency from user message to Gemini response rendering. | Measure network request duration in browser dev tools. | **Requires measurement**. |

## 2. Scale / Performance

- **Redis Caching Optimization**: Implemented a read-through Redis cache for the public `/api/doctor/list` endpoint, replacing MongoDB `find()` queries with O(1) Redis `GET` lookups. *Latency improvement requires measurement.*
- **Data Denormalization**: Embedded full user and doctor object snapshots into the `appointment` document to eliminate the need for SQL-style JOINs (`populate()`) on read-heavy appointment listing endpoints.
- **Image Upload Pipeline**: Used `multer` with `memoryStorage` to stream profile images directly to Cloudinary, bypassing local disk I/O bottlenecks.
- **System Bottleneck (Known)**: The `adminDashboard` API fetches all documents via `find({})` instead of `countDocuments()`, making it vulnerable to O(N) memory exhaustion as the dataset grows. *Memory impact at 10k records requires measurement.*
- **System Bottleneck (Known)**: The AI chatbot injects all doctor records via `find({})` into every Gemini prompt. *Maximum context window capacity before failure requires measurement.*

## 3. Technical Complexity

- **RAG-lite (Retrieval-Augmented Generation) Implementation**: Engineered a context-injection system for the Google Gemini LLM. Fetches live doctor records from MongoDB, serializes them to JSON, and dynamically builds system prompts on every chatbot interaction to prevent AI hallucinations.
- **Actionable AI Output Routing**: Constrained the LLM via prompt engineering to output strict Markdown links mapped to React Router slugs (e.g., `[Dr. Name](/appointment/dr-slug)`). Overrode `react-markdown` link components to intercept clicks, verify JWT auth state, and execute client-side navigation without page reloads.
- **Appointment Slot Matrix Algorithm**: Developed an algorithm to dynamically generate 30-minute time slots over a 7-day rolling window, mathematically excluding lunch hours (1 PM–5 PM) and performing O(1) lookups against a nested `slots_booked` database object to filter out unavailable times.
- **Payment Gateway State Synchronization**: Integrated Razorpay by mapping the payment gateway's `receipt` field to the MongoDB `appointmentId`, allowing stateless webhook/callback verification to find and update the correct appointment record without an intermediate mapping table.

## 4. Architecture / Backend Design

- **Architecture Type**: Monolithic Express.js REST API serving two separate React/Vite Single Page Applications (SPAs).
- **Database Schema**: 3 primary MongoDB collections (`users`, `doctors`, `appointments`).
- **Authentication Mechanism**: Stateless JSON Web Tokens (JWT) passed via headers.
- **Authorization Mechanism**: 3 dedicated Express middlewares (`authUser`, `authAdmin`, `authDoctor`) enforcing Role-Based Access Control (RBAC) at the route level.
- **External Services**: MongoDB Atlas (Database), Upstash Redis (Caching), Cloudinary (Image CDN), Razorpay (Payments), Google Gemini API (LLM).
- **Cache Invalidation**: Explicit manual invalidation (`DEL` command) triggered on doctor availability updates.

## 5. Algorithms / Optimization

- **Algorithm: Slot Availability Filter**
  - **Problem**: Need to quickly determine if a generated time slot is already booked.
  - **Implementation**: Instead of querying an appointments collection, booked slots are stored on the Doctor document as a dynamic nested object (`{"d_m_yyyy": ["10:00 AM"]}`).
  - **Time Complexity**: O(1) hashmap lookup per slot check (`slots_booked[slotDate].includes(slotTime)`).
  - **Space Complexity**: O(K) where K is the total number of booked slots for a doctor.
- **Technique: Retry with Linear Backoff**
  - **Problem**: External AI APIs (Gemini) frequently return HTTP 429 (Rate Limit) or 503 (Unavailable).
  - **Implementation**: `for` loop catching specific error strings, utilizing `await new Promise(res => setTimeout(res, delay))` with delays increasing from 3000ms to 7000ms.
- **Algorithm: String Normalization (Slugification)**
  - **Problem**: Converting doctor names to URL-safe routing slugs.
  - **Implementation**: RegEx-based replacement: `.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')`.

## 6. Security / Reliability Metrics

- **Authentication**: `bcrypt` password hashing (salt rounds = 10) prevents rainbow table attacks.
- **Input Validation**: Utilized `validator.isEmail()` to sanitize registration inputs.
- **Fault Tolerance**: Implemented exponential/linear backoff retries for external AI service dependencies.
- **Security Gap (Known)**: JWTs currently lack expiration (`expiresIn`), and are stored in `localStorage`, making the system vulnerable to Cross-Site Scripting (XSS).
- **Concurrency Gap (Known)**: The booking flow lacks MongoDB atomic operators (`$push` with `$nin`) or transactions, creating a race condition susceptible to double-bookings under concurrent load.

## 7. Benchmark Opportunities

| Measurement | Why it matters | Exact thing to test | Expected output |
|---|---|---|---|
| **Cache Hit Ratio & Latency** | Proves the value of the Redis integration on the resume. | Load test `GET /api/doctor/list` with 500 concurrent users using `k6`. Compare p95 latency with Redis enabled vs disabled. | Metric (e.g., "Reduced p95 latency by X ms") |
| **Prompt Injection Token Count** | Determines the scalability limit of the chatbot. | Measure the token length of the `JSON.stringify(doctors)` payload as doctor count increases to 100. | Metric (e.g., "Supports context injection of up to X doctors") |
| **Concurrent Booking Limits** | Identifies the exact breaking point of the race condition. | Run a JMeter script sending simultaneous POST requests to book the exact same doctor slot. | System limits verified |
| **API Response Time for AI** | Quantifies the user experience for the AI features. | Measure the average response time of `/api/ai/predict-specialist` over 50 calls. | Metric (e.g., "Maintained average AI response latency of X ms") |

## 8. Resume-Worthy Evidence

| Category | Evidence | Actual Measurement | Verification Status |
|---|---|---:|---|
| Architecture | Designed RESTful backend handling 24 API endpoints serving dual React SPAs. | 24 endpoints | **Verified** |
| Architecture | Built role-based access control (RBAC) supporting 3 distinct user scopes. | 3 roles | **Verified** |
| Technical complexity | Engineered RAG-lite pipeline injecting live DB context into Gemini LLM prompts. | Implementation | **Verified** |
| Technical complexity | Implemented Markdown-to-React parsing intercepting LLM links for secure client-side SPA routing. | Implementation | **Verified** |
| Algorithm / optimization | Developed O(1) hashmap lookup algorithm for time-slot availability filtering. | O(1) lookup | **Verified** |
| Algorithm / optimization | Implemented fault-tolerance with 3-attempt linear backoff for external API rate limits. | 3 retries | **Verified** |
| Scale / performance | Integrated Redis read-through caching for high-traffic endpoints. | Cache TTL: 3600s | **Verified** (Performance requires measurement) |
| Scale / performance | Optimized database reads by denormalizing user/doctor snapshots into appointment records. | DB Schema | **Verified** (Performance requires measurement) |
| Real measurable result | Reduced API p95 latency on doctor listing via Redis caching. | X ms | **Requires measurement** |
| Real measurable result | Maintained AI processing latency during concurrent prompt injections. | X ms | **Requires measurement** |
