# 10 — Interview Questions & Answers

---

## Basic Questions

### Q1: Tell me about your project.
**Answer**: "I built a full-stack Doctor Appointment System using the MERN stack. Patients can browse doctors by specialty, book 30-minute appointment slots, and pay via Razorpay. What makes it unique is the AI integration — I built an AI Symptom Checker using Google Gemini that predicts which specialist a patient needs, and an AI Medical Chatbot that has real-time context of all doctors in the database and recommends available doctors with clickable booking links. The system supports three roles — Patient, Doctor, and Admin — each with their own authenticated dashboard. I also implemented Redis caching for the doctor listing API with manual cache invalidation."

### Q2: What are the main features?
**Answer**:
1. User registration/authentication with JWT
2. Browse and filter doctors by specialty
3. Book appointments with 30-minute slot selection (7-day window)
4. Online payment via Razorpay
5. AI Symptom Checker (Gemini-powered specialist prediction)
6. AI Medical Chatbot with live database context injection
7. Admin dashboard (add doctors, manage appointments, analytics)
8. Doctor panel (manage appointments, view earnings)
9. Redis caching with cache invalidation
10. Dark mode support

### Q3: How many collections does your database have?
**Answer**: "Three — `users` for patient accounts, `doctors` for doctor profiles with their booked slots, and `appointments` which store snapshots of both user and doctor data at booking time for historical accuracy."

### Q4: What is the tech stack and why?
**Answer**: "React with Vite for two separate frontends (patient + admin), Node.js with Express for the API server, MongoDB Atlas for the database, Redis (Upstash) for caching, Cloudinary for image storage, Razorpay for payments, and Google Gemini for AI features. I chose the MERN stack for JavaScript end-to-end consistency, MongoDB for its flexible document model that suits the embedded snapshot pattern in appointments, and Redis for its sub-millisecond reads to reduce database load on the frequently-called doctor listing endpoint."

---

## Architecture Questions

### Q5: Draw the architecture of your system.
**Answer**: (See 02-architecture.md for the full whiteboard explanation sequence. Key points: two React frontends → single Express API → MongoDB + Redis + Cloudinary + Razorpay + Gemini.)

### Q6: Why two separate frontend apps instead of one?
**Answer**: "Security and separation of concerns. Admin components and routes are never shipped to patient browsers — there's no risk of a patient accessing admin UI by manipulating routes. It also allows independent deployment — I can update the patient app without affecting the admin panel. The trade-off is some code duplication (like the Logo component and theme toggle), which I'd address by extracting shared components into a shared npm package or monorepo."

### Q7: How does a request flow through your backend?
**Answer**: "HTTP request → Express global middleware (JSON parser, CORS) → route matching → route-level middleware (JWT auth, Multer for files) → controller function → Mongoose model → MongoDB → response. The auth middleware extracts the JWT from the request header, verifies it, decodes the user ID, and injects it into `req.body` so the controller can identify the authenticated user."

### Q8: Why did you use a monolithic backend instead of microservices?
**Answer**: "For the project's current scale, a monolith is the right choice. It's simpler to develop, debug, and deploy. The overhead of microservices (service discovery, inter-service communication, distributed tracing, separate databases) isn't justified until you have team boundaries or specific components that need independent scaling. If I needed to scale the AI features independently from the appointment booking, I'd extract them into a separate service."

---

## Backend Questions

### Q9: How does your authentication work?
**Answer**: "I use JWT-based stateless authentication with three separate middleware. When a patient registers or logs in, the server generates a JWT containing `{id: userId}` and returns it. The frontend stores it in localStorage and sends it in request headers. The `authUser` middleware verifies the token and injects the decoded `userId` into `req.body`. The admin JWT is different — it's a concatenation of the admin email and password, verified by comparing the decoded string. The doctor JWT follows the same pattern as the user JWT but with `docId`."

**Follow-up: "Why separate middleware for each role?"**
> "To enforce role-based access control at the route level. A patient's JWT can never authenticate as an admin because the admin middleware compares the decoded payload against the admin credentials. It's a simple but effective role separation without needing a complex RBAC system."

### Q10: Explain the Razorpay payment flow.
**Answer**: "It's a two-step flow. First, when the patient clicks 'Pay Online', the frontend calls my backend which creates a Razorpay order with the appointment amount. The backend returns the order object. Then the frontend opens the Razorpay checkout popup using their JavaScript SDK. After the patient completes payment (UPI, card, etc.), Razorpay calls a handler callback with the `razorpay_order_id`. The frontend sends this to my verification endpoint, which fetches the order status from Razorpay's servers and updates the appointment's `payment` field to `true`. I linked appointments to Razorpay orders using the `receipt` field — I set it to the `appointmentId`, so during verification I can find which appointment to update without an extra mapping table."

### Q11: How does your retry logic for AI endpoints work?
**Answer**: "Both the symptom checker and chatbot controllers have retry logic that handles transient failures from the Gemini API. If a request fails with a 429 (rate limit) or 503 (service unavailable), it waits and retries up to 3 times with linearly increasing delays — 3 seconds, 5 seconds, then 7 seconds. If all retries fail, it returns a user-friendly error message. The implementation checks the error message string for '429' or '503' — not the most robust approach, but effective for the current use case."

**Follow-up: "How would you improve it?"**
> "I'd switch to true exponential backoff with jitter (delay * 2 + random offset to avoid thundering herd), add a circuit breaker that stops calling Gemini after N consecutive failures, and use a library like `p-retry` instead of hand-rolling the loop."

### Q12: Why do some of your error responses return HTTP 200?
**Answer**: "That's an inconsistency I'm aware of. Some controllers use `res.json({success: false, message: '...'})` which defaults to status 200, while others properly use `res.status(400).json(...)`. The frontend relies on the `success` field in the response body rather than HTTP status codes. In a production system, I'd standardize on proper HTTP status codes — 400 for validation errors, 401 for auth errors, 404 for not found, 500 for server errors — because it's RESTful convention and works better with HTTP caching and monitoring tools."

---

## Database Questions

### Q13: Why do you embed user and doctor data in appointments instead of using references?
**Answer**: "For historical accuracy. If a doctor changes their fee from ₹500 to ₹700, the appointment should still show ₹500 because that's what the patient agreed to pay. By taking a snapshot at booking time, the appointment record is self-contained and immune to future changes. The trade-off is larger document size — each appointment contains full copies of both user and doctor data. If I needed to update how appointments are displayed (e.g., doctor changed their photo), I'd have to update all appointment snapshots, which is expensive."

### Q14: How does the `slots_booked` field work?
**Answer**: "It's a nested object on the doctor document where keys are date strings in `d_m_yyyy` format and values are arrays of booked time strings. For example: `{'3_10_2026': ['10:00 AM', '10:30 AM']}`. When a patient books, the backend pushes the time into the array. When checking availability, it checks if the time already exists in the array. When cancelling, it filters the time out. I used `minimize: false` in the Mongoose schema options to prevent Mongoose from stripping empty objects, which would break the logic."

**Follow-up: "What's the problem with this approach?"**
> "Two problems. First, the object grows unboundedly — past dates are never cleaned up. A busy doctor would accumulate hundreds of date keys over months. Second, there's a race condition — the booking flow reads the slots, checks availability in memory, and writes back. Two concurrent requests could both read the same state and both succeed, causing a double booking. I'd fix the race condition by using MongoDB's atomic `$push` with a `$nin` condition in a single `updateOne` call."

### Q15: Why did you choose MongoDB over PostgreSQL?
**Answer**: "The embedded snapshot pattern for appointments and the dynamic `slots_booked` object are natural fits for MongoDB's document model. In PostgreSQL, I'd need separate tables for user snapshots, doctor snapshots, and slot tracking, with JOIN queries to reconstruct appointment details. MongoDB also gave me schema flexibility during rapid development — I could add fields without migrations. The trade-off is weaker transaction support — PostgreSQL would be better for the slot booking flow where atomicity matters."

### Q16: What indexes does your database have?
**Answer**: "Only the default `_id` indexes and the `unique: true` index on the `email` field for both users and doctors. This is a gap — the `appointmentModel` has no indexes on `userId` or `docId`, which means queries like `find({userId})` and `find({docId})` are full collection scans. I should add compound indexes on `{userId, cancelled}` and `{docId, cancelled}` to optimize the most common query patterns."

---

## Frontend Questions

### Q17: How does state management work in your frontend?
**Answer**: "I use React Context API. The `AppContext` holds global state — the doctor list, user token, user data, theme preference, and shared functions like `getDoctorsData()` and `formatDocNameForSlug()`. The context provider wraps the entire app in `main.jsx`. Token is persisted in localStorage and loaded on mount. The admin dashboard has three separate contexts — `AppContext` for shared utilities, `AdminContext` for admin-specific data, and `DoctorContext` for doctor-specific data."

### Q18: How does the chatbot render clickable doctor links?
**Answer**: "The backend instructs Gemini to format doctor names as Markdown links like `[**Dr. Name**](/appointment/dr-name)`. The frontend uses the `react-markdown` library to parse this Markdown into React elements. I override the `a` tag component in react-markdown with a custom handler that: 1) prevents default browser navigation with `e.preventDefault()`, 2) checks `localStorage` for the auth token, 3) if not logged in — shows an alert and navigates to `/login`, 4) if logged in — uses React Router's `navigate()` function to navigate within the SPA without a page reload."

### Q19: How does the slot selection UI work?
**Answer**: "The `Appointment.jsx` component generates available slots for the next 7 days using a `getAvailableSlots()` function. It loops through 7 days, generates 30-minute time slots from 10 AM to 8 PM (skipping 1-5 PM for lunch), and filters out already-booked slots by checking the doctor's `slots_booked` object. The UI shows two rows — day tabs at the top, time slots below. Selecting a day tab shows that day's available slots. The state tracks `slotIndex` (which day) and `slotTime` (which time)."

---

## Algorithm Questions

### Q20: What's the time complexity of your slot generation algorithm?
**Answer**: "O(1) — constant time. It loops through 7 days × ~16 possible slots per day (6 morning + 6 evening, adjusted for today's time). That's at most 112 iterations. The slot availability check against `slots_booked` is O(k) per slot where k is the number of booked slots for that date, but typically k is small (a doctor has ~20 slots per day max). So the overall complexity is O(7 × 16 × k) which is practically constant."

### Q21: How does the specialty filtering work?
**Answer**: "The Doctor page uses a `normalizeSpeciality()` function that lowercases the input, trims whitespace, collapses multiple spaces, and removes trailing 's' — so 'Pediatricians' matches 'Pediatrician'. The filtered list is computed by comparing the URL parameter's normalized form against each doctor's normalized specialty. This runs on every render when the specialty parameter changes."

---

## Security Questions

### Q22: How are passwords stored?
**Answer**: "Using bcrypt with a salt factor of 10. On registration, `bcrypt.genSalt(10)` generates a random salt, then `bcrypt.hash(password, salt)` produces the hash. On login, `bcrypt.compare(password, user.password)` verifies the plaintext against the stored hash. The salt is embedded in the hash string — bcrypt handles this automatically. Salt factor 10 means ~10 rounds of key expansion, making brute-force attacks computationally expensive."

### Q23: What security vulnerabilities exist in your current implementation?
**Answer**: "I'm aware of several. First, JWTs have no expiration — once issued, they're valid forever. Second, tokens are stored in localStorage, which is vulnerable to XSS. Third, there's no rate limiting, so login endpoints could be brute-forced and AI endpoints could be abused. Fourth, CORS is fully open — any origin can make API requests. Fifth, Multer has no file type or size validation — someone could upload a 1GB non-image file. Sixth, the admin JWT payload contains the plain email+password concatenation, which would be exposed if the JWT secret is compromised."

**Follow-up: "How would you fix the most critical one?"**
> "The most critical is JWT expiration + storage. I'd add `expiresIn: '15m'` for access tokens, implement a refresh token flow with httpOnly cookies, and store refresh tokens in a Redis blocklist for revocation capability. The cookie would have `httpOnly`, `secure`, and `SameSite=Strict` flags."

### Q24: Is there a way to prevent the double-booking race condition?
**Answer**: "Yes, three approaches. First, MongoDB atomic update — use `updateOne` with `$push` and `$nin` condition so the update only succeeds if the slot isn't already booked. Second, MongoDB transactions — wrap the read-check-write in a transaction with the `WiredTiger` storage engine. Third, application-level locking — use a distributed lock (Redis `SETNX`) to ensure only one request processes a given doctor+date+time combination at a time. I'd go with the atomic update approach as it's the simplest and most efficient."

---

## Scalability Questions

### Q25: What happens if your app gets 100K users?
**Answer**: "Several things would break. The dashboard endpoints fetch ALL records from three collections just to count them — that would consume gigabytes of memory. The doctor listing would be fine thanks to Redis caching (after fixing the cache order bug), but the chatbot would hammer the database because it queries all doctors on every message. I'd prioritize: 1) Switch dashboard to `countDocuments()`, 2) Add database indexes on `userId` and `docId` in appointments, 3) Add pagination to all list endpoints, 4) Cache doctor data for the chatbot, 5) Horizontal scale the Express server behind a load balancer."

### Q26: How would you implement real-time notifications?
**Answer**: "I'd use WebSockets via Socket.IO. When a patient books an appointment, the server emits an event to the doctor's socket room. When a doctor completes/cancels, the patient's room gets notified. For scaling WebSockets across multiple server instances, I'd use the Redis adapter for Socket.IO (`@socket.io/redis-adapter`) — it uses Redis Pub/Sub to broadcast events across instances. For users not currently connected, I'd queue notifications and deliver them on next connection."

---

## Debugging Questions

### Q27: "A patient says their appointment isn't showing up after booking. How would you debug?"
**Answer**: "First, I'd check the network tab in the browser to see if the `POST /api/user/book-appointment` request succeeded — check the response for `{success: true}`. If the request failed, I'd check the server logs for the error. If it succeeded, I'd check if the `GET /api/user/appointment` call is returning the new appointment — it might be a frontend state issue. I'd also check if the patient's `userId` in the appointment matches what the auth middleware injected. In MongoDB, I'd query `db.appointments.find({userId: '...'})` to verify the record exists. One common issue could be that `getDoctorsData()` is refreshing but `getUserAppointments()` isn't being called."

### Q28: "The Redis cache shows stale doctor data. How would you fix it?"
**Answer**: "I'd first check which operations modify doctor data and verify each one invalidates the cache. Currently, only `changeAvailability()` calls `redisClient.del('all_doctors')`. But `addDoctor`, `updateDoctorProfile`, and any admin-side doctor updates do NOT invalidate the cache. I'd add `redisClient.del('all_doctors')` to every controller that modifies doctor data. I'd also add error handling around the `DEL` call — if Redis is temporarily unavailable, the cache won't be invalidated and stale data will persist until TTL expires."

### Q29: "The AI chatbot is responding slowly. How would you investigate?"
**Answer**: "I'd break down the response time into components: 1) MongoDB query time for fetching doctors, 2) Gemini API response time, 3) Network latency. I'd add timing logs: `console.time('db')` before the find query and `console.timeEnd('db')` after, same for the Gemini call. If the DB query is slow, I'd cache doctor data in Redis for the chatbot. If Gemini is slow, I'd check if we're hitting rate limits (429s triggering retries with 3-15 second waits). I'd also check if the prompt is too large — a large doctor JSON in the prompt increases Gemini's processing time."

---

## Design Decision Questions

### Q30: "Why not use a pre-built chatbot service like Dialogflow instead of building your own?"
**Answer**: "Dialogflow or Rasa would provide a more structured chatbot with intent classification and entity extraction. But for this use case, I needed the chatbot to have real-time knowledge of my specific doctor database — their availability, fees, and specialties. With Gemini, I can inject the latest doctor data into every request. Dialogflow would require constantly syncing my database to Dialogflow's training data. The trade-off is that my approach is stateless (no conversation memory) and the prompt engineering is more fragile than Dialogflow's intent matching."

### Q31: "Why did you use Cloudinary instead of storing images on the server?"
**Answer**: "Three reasons. First, the backend is deployed on Render which has ephemeral storage — files would be lost on every deploy. Second, Cloudinary provides a CDN, so images are served from edge locations close to the user, reducing latency. Third, it handles image optimization automatically — format conversion, compression, and responsive sizing. The alternative of AWS S3 + CloudFront would give more control but requires more configuration (IAM policies, bucket policies, CloudFront distribution setup)."

---

## Challenge Questions (Testing If You Actually Built This)

### Q32: "What is `minimize: false` in the doctor schema and why do you need it?"
**Answer**: "It's a Mongoose schema option that prevents Mongoose from removing empty objects when saving to MongoDB. Without it, if `slots_booked` is `{}`, Mongoose would strip it from the document entirely. Then when the booking code tries to access `docData.slots_booked`, it would be `undefined`, and `slots_booked[slotDate]` would throw an error. Setting `minimize: false` ensures the empty `{}` is preserved."

### Q33: "Why does your `authUser` middleware set BOTH `req.body.userId` and `req.userId`?"
**Answer**: "Because of GET requests. GET requests don't have a body — `req.body` is either `undefined` or an empty object. My profile endpoints use `GET` method, so the controller accesses `req.userId` directly. But booking and appointment endpoints use `POST`, where the userId is read from `req.body.userId`. The dual injection is a fix I implemented to support both patterns without refactoring all controllers."

### Q34: "In your chatbot, what happens if a user clicks a doctor link but isn't logged in?"
**Answer**: "The `handleDoctorClick` function in `Chatbot.jsx` checks `localStorage.getItem('token')` before navigating. If the token doesn't exist, it shows a browser `alert('Please login to book an appointment with this doctor.')`, then navigates to `/login` using React Router, and closes the chat window by setting `isOpen` to false."

### Q35: "How do you convert a doctor's name to a URL slug?"
**Answer**: "The `formatDocNameForSlug()` function in `AppContext.jsx` takes the name, converts to lowercase, replaces all non-alphanumeric characters with hyphens using a regex `[^a-z0-9]+`, and removes leading/trailing hyphens. So 'Dr. Swastik Sharma' becomes 'dr-swastik-sharma'. This slug is used in the URL path for doctor booking pages, and the `Appointment.jsx` component matches doctors by comparing the URL slug against the slugified name of each doctor in the database."

### Q36: "What does the `receipt` field in your Razorpay order do?"
**Answer**: "It's a bridge between Razorpay and my database. When creating a Razorpay order, I set `receipt` to the `appointmentId`. After payment, when the frontend sends the `razorpay_order_id` for verification, I fetch the order details from Razorpay, and `orderInfo.receipt` gives me back the `appointmentId`. I use this to find and update the correct appointment's `payment` status — without needing a separate order-to-appointment mapping table."

### Q37: "You have a bug in your `doctorsList` function. Can you identify it?"
**Answer**: "Yes. The MongoDB query `doctorModel.find().select(['-password', '-email']).sort({ date: -1 })` runs BEFORE the Redis cache check `redisClient.get('all_doctors')`. This means the database is hit on EVERY request, regardless of whether the cache has data. The MongoDB result is stored in a `const doctors` variable, and if the cache has data, the function returns the cached version but the DB query has already executed. The fix is to check Redis first, and only query MongoDB on a cache miss."

### Q38: "There's a critical bug in your `loginDoctor` function. What is it?"
**Answer**: "The bcrypt comparison is inverted. The code says `if (!isMatch)` — generate token (when passwords DON'T match) and `else` — return 'Invalid credentials' (when passwords DO match). So doctors can only log in with the WRONG password. It should be `if (isMatch)` to generate the token when the password DOES match."
