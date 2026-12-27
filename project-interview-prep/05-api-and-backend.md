# 05 — API & Backend

---

## API Endpoint Table

### User Routes (`/api/user`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/user/register` | ❌ | Register new patient |
| POST | `/api/user/login` | ❌ | Patient login |
| GET | `/api/user/get-profile` | `authUser` | Get logged-in user's profile |
| POST | `/api/user/update-profile` | `authUser` + `multer` | Update profile (with optional image) |
| POST | `/api/user/book-appointment` | `authUser` | Book a doctor appointment |
| GET | `/api/user/appointment` | `authUser` | List all user's appointments |
| POST | `/api/user/cancel-appointment` | `authUser` | Cancel an appointment |
| POST | `/api/user/payment-razorpay` | `authUser` | Create Razorpay payment order |
| POST | `/api/user/verify-razorpay` | `authUser` | Verify Razorpay payment |

### Admin Routes (`/api/admin`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/admin/login` | ❌ | Admin login |
| POST | `/api/admin/add-doctor` | `authAdmin` + `multer` | Add new doctor (with image) |
| POST | `/api/admin/all-doctors` | `authAdmin` | Get all doctors list |
| POST | `/api/admin/change-availability` | `authAdmin` | Toggle doctor availability |
| GET | `/api/admin/appointments` | `authAdmin` | Get all appointments |
| POST | `/api/admin/cancel-appointment` | `authAdmin` | Cancel any appointment |
| GET | `/api/admin/dashboard` | `authAdmin` | Get dashboard analytics |

### Doctor Routes (`/api/doctor`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/doctor/list` | ❌ | Public doctor listing (with Redis cache) |
| POST | `/api/doctor/login` | ❌ | Doctor login |
| GET | `/api/doctor/appointments` | `authDoctor` | Get doctor's appointments |
| POST | `/api/doctor/complete-appointment` | `authDoctor` | Mark appointment as completed |
| POST | `/api/doctor/cancel-appointment` | `authDoctor` | Cancel appointment |
| GET | `/api/doctor/dashboard` | `authDoctor` | Get doctor's dashboard data |
| GET | `/api/doctor/profile` | `authDoctor` | Get doctor's profile |
| POST | `/api/doctor/update-profile` | `authDoctor` | Update doctor's profile |

### AI Routes (`/api/ai`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/ai/predict-specialist` | ❌ | AI symptom analysis |

### Chatbot Routes (`/api/chat`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/chat/ask` | ❌ | AI medical chatbot |

---

## Detailed Endpoint Documentation

### POST `/api/user/register`
- **File**: [`userController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/userController.js#L12-L52) → `registerUser`
- **Request Body**: `{ name, email, password }`
- **Validations**:
  - All fields required (400)
  - `validator.isEmail(email)` (400)
  - `password.length < 8` (400)
  - Duplicate email check via `findOne({email})` (409)
- **Process**: Hash password (bcrypt, salt=10) → Save user → Generate JWT with `{id: user._id}` → Return token
- **Response**: `{ success: true, token }` or error
- **Error handling**: Catches MongoDB duplicate key error (code 11000)

### POST `/api/user/book-appointment`
- **File**: [`userController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/userController.js#L132-L189) → `bookAppointment`
- **Auth**: `authUser` (JWT required)
- **Request Body**: `{ docId, slotDate, slotTime }` (userId injected by middleware)
- **Process**:
  1. Fetch doctor by ID
  2. Check `docData.available === true`
  3. Check if `slots_booked[slotDate]` contains `slotTime`
  4. If available, push time into array
  5. Fetch user data
  6. Delete `slots_booked` from docData snapshot
  7. Create appointment with embedded snapshots
  8. Save appointment
  9. Update doctor's `slots_booked`
- **Response**: `{ success: true, message: "Appointment Booked" }`
- **Edge case**: No transaction — race condition possible

### POST `/api/user/payment-razorpay`
- **File**: [`userController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/userController.js#L248-L272) → `paymentRazorpay`
- **Auth**: `authUser`
- **Request Body**: `{ appointmentId }`
- **Process**: Fetch appointment → Validate not cancelled → Create Razorpay order (amount in paise) → Return order
- **Response**: `{ success: true, order }`

### POST `/api/user/verify-razorpay`
- **File**: [`userController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/userController.js#L274-L291) → `verifyRazorpay`
- **Request Body**: `{ razorpay_order_id }`
- **Process**: Fetch order from Razorpay → Check status (`'paid'` or `'created'`) → Update appointment `payment: true`
- **⚠️ Issue**: Accepts `'created'` status (for testing). Production should only accept `'paid'`.

### POST `/api/ai/predict-specialist`
- **File**: [`aiController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/aiController.js#L3-L76) → `predictSpecialist`
- **Auth**: None (public)
- **Request Body**: `{ symptoms: ["Fever", "Cough"] }`
- **Process**: Join symptoms → Build system prompt with fixed specialty list → Call Gemini with retry logic → Trim response → Return specialist name
- **Response**: `{ success: true, specialist: "General physician" }`

### POST `/api/chat/ask`
- **File**: [`chatbotController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/chatbotController.js#L5-L73) → `handleChat`
- **Auth**: None (public)
- **Request Body**: `{ message: "I need a skin doctor" }`
- **Process**: Fetch ALL doctors from MongoDB → Build system prompt with JSON.stringify(doctors) → Call Gemini with retry → Return AI response
- **Response**: `{ success: true, reply: "Based on your symptoms..." }`

---

## Backend Structure

```
backend/
├── server.js              ← Entry point: Express app setup, middleware, route mounting
├── config/
│   ├── mongoose.js        ← MongoDB connection
│   ├── redis.js           ← Redis client setup + auto-connect
│   ├── cloudinary.js      ← Cloudinary SDK configuration
│   └── gemini.js          ← Google GenAI SDK initialization
├── middlewares/
│   ├── authUser.js        ← JWT verification for patients
│   ├── authAdmin.js       ← JWT verification for admin
│   ├── authDoctor.js      ← JWT verification for doctors
│   └── multer.js          ← File upload (memory storage)
├── models/
│   ├── userModel.js       ← Mongoose schema for patients
│   ├── doctorModel.js     ← Mongoose schema for doctors
│   └── appointmentModel.js ← Mongoose schema for appointments
├── routes/
│   ├── userRoute.js       ← Patient API endpoints
│   ├── adminRoute.js      ← Admin API endpoints
│   ├── doctorRoute.js     ← Doctor API endpoints
│   ├── aiRoute.js         ← AI symptom checker endpoint
│   └── chatbotRoute.js    ← AI chatbot endpoint
└── controllers/
    ├── userController.js   ← Patient business logic (register, login, book, pay)
    ├── adminController.js  ← Admin business logic (add doctor, dashboard)
    ├── doctorControllers.js ← Doctor business logic (appointments, profile, caching)
    ├── aiController.js     ← AI symptom prediction logic
    └── chatbotController.js ← AI chatbot logic
```

---

## How a Request Travels Through the Backend

```
1. HTTP Request arrives at Express server (server.js)
         ↓
2. Global Middleware:
   - express.json() → parses JSON body
   - express.urlencoded({extended: true}) → parses form data
   - cors() → adds CORS headers (allows ALL origins)
         ↓
3. Route Matching:
   - app.use('/api/user', userRouter) → matches /api/user/*
   - app.use('/api/admin', adminRouter) → matches /api/admin/*
   - etc.
         ↓
4. Route-Level Middleware (in order defined on the route):
   - authUser / authAdmin / authDoctor → verifies JWT, injects user ID
   - upload.single('image') → processes multipart file upload (if applicable)
         ↓
5. Controller Function:
   - Receives req (with userId/docId injected by auth middleware)
   - Validates input
   - Performs business logic
   - Interacts with Models (MongoDB via Mongoose)
   - Interacts with external services (Cloudinary, Razorpay, Gemini, Redis)
   - Sends JSON response
```

---

## Middleware Details

### `authUser` ([`middlewares/authUser.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/authUser.js))
1. Extracts token from `Authorization: Bearer <token>` header OR custom `token` header.
2. Verifies JWT using `process.env.JWT_SECRET`.
3. Decodes `{id: userId}` from the token.
4. Injects `req.body.userId = decoded.id` AND `req.userId = decoded.id`.
5. The dual injection is a fix for GET requests (which don't have a body).

### `authAdmin` ([`middlewares/authAdmin.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/authAdmin.js))
1. Extracts token from `Authorization: Bearer <token>` header OR custom `atoken` header.
2. Verifies JWT.
3. **Special**: The decoded payload is compared against `process.env.ADMIN_EMAIL + process.env.ADMIN_PASSWORD`. The admin JWT payload is the concatenation of email+password (not an object).
4. This means admin authentication is **hardcoded** — there's only one admin, defined in `.env`.

### `authDoctor` ([`middlewares/authDoctor.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/authDoctor.js))
1. Same extraction pattern as authUser.
2. Verifies JWT, decodes `{id: docId}`.
3. Injects `req.body.docId = decoded.id`.

### `multer` ([`middlewares/multer.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/multer.js))
- Uses `memoryStorage` — files are stored in memory as Buffer objects.
- No file size limit configured.
- No file type validation (accepts any file type).
- Used for: doctor image upload (admin add-doctor) and user profile image upload.

---

## Important Backend Design Notes

### 1. No Service Layer
Controllers directly interact with Mongoose models. There is no separate service/repository layer. This is fine for the current project size but would become unwieldy in a larger codebase.

### 2. No Centralized Error Handling
Each controller has its own try/catch with `console.log(error)`. There is no Express error-handling middleware (`app.use((err, req, res, next) => ...)`).

### 3. Inconsistent Response Status Codes
Some error responses use `res.json(...)` (default 200 status) instead of `res.status(4xx).json(...)`. For example, `bookAppointment` returns `res.json({ success: false, message: 'Doctor not available' })` with a 200 status code.

### 4. DNS Configuration
`server.js` starts with:
```javascript
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '8.8.4.4']);
```
This forces Google DNS — likely a fix for DNS resolution issues on Render's hosting environment.

### 5. Doctor Login Bug
In [`doctorControllers.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/doctorControllers.js#L60-L83) `loginDoctor()`:
```javascript
const isMatch = await bcrypt.compare(password, doctor.password)
if (!isMatch) {  // ← Bug: should be `if (isMatch)`
    const token = jwt.sign({ id: doctor._id }, process.env.JWT_SECRET)
    res.json({ success: true, token })
} else {
    res.json({ success: false, message: 'Invalid credentials' })
}
```
**The condition is inverted.** `!isMatch` generates the token (when passwords DON'T match), and `isMatch` returns "Invalid credentials" (when passwords DO match). This means **doctor login is broken** — doctors can only log in with WRONG passwords.
