# 06 — Important Implementation Details

---

## 1. AI Symptom Checker with Constrained Prompt Engineering

### Problem it solves
Given a list of symptoms from a patient, predict which medical specialist they should visit — returning ONLY a specialty that exists in the system's database.

### How it works
- **File**: [`backend/controllers/aiController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/aiController.js)
- The system prompt constrains Gemini to respond with ONLY one of 7 predefined specialty strings.
- Symptoms are joined into a comma-separated string and sent as the user content.
- The response is `.trim()`-ed to remove whitespace/newlines that the model might add.
- The trimmed string is used directly as a URL route parameter on the frontend (`/doctors/{specialty}`).

### Why this approach
- **Constrained output**: The prompt explicitly says "Do NOT write any extra words." This makes the AI response deterministic enough to use as a routing parameter.
- **No classification model needed**: Instead of training a custom ML model for symptom→specialist mapping, the project uses prompt engineering with an LLM. This is faster to implement and handles ambiguous symptoms naturally.

### Alternatives
- Custom ML model (scikit-learn, TensorFlow) — more accurate but requires training data and model hosting.
- Rule-based symptom mapping (if-else) — simpler but can't handle ambiguous/combined symptoms.
- GPT-4 or Claude — more powerful but more expensive.

### Limitations
- The model might occasionally return text that doesn't exactly match one of the 7 specialties.
- No validation on the backend to check if the response is one of the allowed specialties.
- Limited to 15 predefined symptoms in the frontend checkbox list.

### Time/Space Complexity
- **Time**: O(1) on the backend (single API call + string trim). Gemini response time is ~1-3 seconds.
- **Space**: O(1) — no data structures beyond the prompt string.

### Possible follow-up questions
- "What if Gemini returns an unexpected specialty?" → The frontend would navigate to `/doctors/<unexpected>` and show an empty list. Could add backend validation.
- "Why not train your own model?" → For a project of this scale, prompt engineering is faster to iterate on. A custom model would require labeled training data.
- "Is the response guaranteed to be one of the 7?" → No. LLMs can deviate. Could add a post-processing step to fuzzy-match the response.

---

## 2. AI Medical Chatbot with Live Database Context Injection

### Problem it solves
Patients want to ask natural language questions about doctors and get actionable responses with direct booking links — without the AI hallucinating about doctors that don't exist.

### How it works
- **Files**: [`backend/controllers/chatbotController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/chatbotController.js) + [`frontend/src/components/Chatbot.jsx`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/frontend/src/components/Chatbot.jsx)
- **Backend**: On every chat request, ALL doctors are fetched from MongoDB and `JSON.stringify()`-ed into the system prompt.
- **Prompt engineering**: The AI is instructed to format doctor names as Markdown links with slugified URLs (e.g., `[**Dr. X**](/appointment/dr-x)`).
- **Frontend**: Uses `react-markdown` with a custom `a` component that intercepts link clicks:
  - Checks `localStorage` for authentication token
  - If not logged in → alert + redirect to `/login`
  - If logged in → `navigate(href)` via React Router

### Algorithm: Name-to-slug conversion
```javascript
// In AppContext.jsx
const formatDocNameForSlug = (name) => {
    if (!name) return '';
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
};
```
- Converts "Dr. Swastik Sharma" → "dr-swastik-sharma"
- Removes non-alphanumeric characters, replaces spaces with hyphens, trims leading/trailing hyphens.

### Why this approach
- **Grounding the AI**: By injecting real database records into the prompt, the AI can only recommend doctors that actually exist.
- **Actionable output**: Markdown links are rendered as clickable elements that navigate within the SPA.
- **No separate NLP pipeline**: Uses the LLM itself for intent classification + response generation.

### Limitations
- **Performance**: Every chat message triggers a full `doctorModel.find({})` query. No caching.
- **Stateless**: Backend doesn't maintain conversation history. Each request is independent. The AI has no memory of previous turns.
- **Context window**: If the doctor database grows large, `JSON.stringify(doctors)` could exceed Gemini's context window.
- **Slug mismatch risk**: The AI generates slugs based on prompt instructions, but the frontend generates slugs based on `formatDocNameForSlug()`. If the AI produces a slightly different slug, the link won't match.

### Time/Space Complexity
- **Time**: O(n) per request where n = number of doctors (MongoDB query + JSON serialization).
- **Space**: O(n) for the doctor data in the prompt string.

---

## 3. Appointment Slot Generation Algorithm

### Problem it solves
Generate available 30-minute time slots for the next 7 days, excluding already-booked slots and lunch hours.

### How it works
- **File**: [`frontend/src/pages/Appointment.jsx`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/frontend/src/pages/Appointment.jsx#L36-L103) → `getAvailableSlots()`
- **Algorithm**:
  1. Loop through 7 days starting from today.
  2. For each day, set start time = 10:00 AM (or current hour + 1 if today).
  3. Set end time = 8:00 PM.
  4. Generate 30-minute intervals.
  5. **Lunch break exclusion**: If current hour is between 1:00 PM and 5:00 PM, skip ahead to 5:00 PM.
  6. For each generated time slot, check against `docInfo.slots_booked[slotDate]`.
  7. Only include slots not already booked.

### Key details
- **Date format for slot matching**: `"d_m_yyyy"` (e.g., `"3_10_2026"`)
- **Time format**: `toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })` — locale-dependent!
- **State management**: Slots are stored as an array of arrays: `docSlots[dayIndex][slotIndex]`

### Limitation: Locale-dependent time format
The `toLocaleTimeString()` output varies by browser locale. In some locales it produces `"10:00 AM"`, in others `"10:00"` (24-hour). This means the time string saved to the database might not match the time string generated for comparison on a different browser/locale. **This is a real bug** that could cause slots to appear available when they're actually booked.

### Time/Space Complexity
- **Time**: O(7 × 16) = O(112) — constant. 7 days × ~16 possible slots per day (10AM-1PM = 6, 5PM-8PM = 6, plus adjustment for today).
- **Space**: O(7 × 16) for the slots array.

---

## 4. JWT-Based Role Authentication System

### Problem it solves
Three different user roles (Patient, Doctor, Admin) need different access levels, handled by a stateless authentication system.

### How it works
- **Files**: [`middlewares/authUser.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/authUser.js), [`middlewares/authAdmin.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/authAdmin.js), [`middlewares/authDoctor.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/middlewares/authDoctor.js)

| Role | Token Header | JWT Payload | Verification |
|---|---|---|---|
| Patient | `token` or `Authorization: Bearer` | `{id: userId}` | Decode → extract `id` → inject into `req.body.userId` |
| Admin | `atoken` or `Authorization: Bearer` | String: `email+password` | Decode → compare with `env.ADMIN_EMAIL + env.ADMIN_PASSWORD` |
| Doctor | `dtoken` or `Authorization: Bearer` | `{id: docId}` | Decode → extract `id` → inject into `req.body.docId` |

### Interesting detail: Admin JWT is different
Admin JWT is signed with `jwt.sign(email+password, secret)` — the payload is a raw string concatenation, not a JSON object. This is unusual but works because the verification just compares the decoded string.

### Why this approach
- **Stateless**: No session store needed. The server doesn't need to track logged-in users.
- **Role separation**: Different middleware for different roles keeps the code clean and prevents role confusion.
- **Dual header support**: Each middleware checks both standard `Authorization: Bearer` and custom headers — providing flexibility for the frontend implementation.

### Limitations
- **No token expiration**: JWTs are generated without `expiresIn`. Once issued, they're valid forever.
- **No refresh token mechanism**: If the JWT is stolen, there's no way to revoke it without changing the JWT_SECRET (which invalidates ALL tokens).
- **Admin has a single hardcoded account**: No admin registration or multi-admin support.

---

## 5. Redis Caching with Manual Cache Invalidation

### Problem it solves
The doctor listing endpoint is called frequently (every page load). Caching reduces MongoDB load.

### How it works
- **Files**: [`backend/controllers/doctorControllers.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/doctorControllers.js#L35-L57) (read) + [`doctorControllers.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/doctorControllers.js#L8-L33) (invalidation)
- **Cache key**: `"all_doctors"`
- **TTL**: 3600 seconds (1 hour)
- **Write pattern**: On cache miss → query MongoDB → `SETEX` in Redis
- **Invalidation**: On availability change → `DEL 'all_doctors'`

### Why Redis (not in-memory cache)
- **Survives server restarts**: Unlike a Node.js variable, Redis persists across deployments.
- **Shared across instances**: If the backend scales to multiple instances, all share the same Redis cache. An in-memory cache would have each instance with its own stale copy.
- **Managed service**: Using Upstash (serverless Redis) — no infrastructure to manage.

### Current bug (already documented)
The MongoDB query runs BEFORE the Redis check, so the database is hit on every request regardless. The cache only helps avoid the JSON serialization + network transfer overhead.

---

## 6. Razorpay Payment Integration

### Problem it solves
Allow patients to pay for appointments online through a trusted payment gateway.

### How it works
- **File**: [`backend/controllers/userController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/userController.js#L242-L291) + [`frontend/src/pages/MyAppointments.jsx`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/frontend/src/pages/MyAppointments.jsx#L56-L103)

**Flow**:
1. Frontend calls `POST /api/user/payment-razorpay` with `appointmentId`.
2. Backend creates a Razorpay order with `amount * 100` (paise conversion).
3. Backend returns the order object to the frontend.
4. Frontend opens Razorpay checkout modal using `new window.Razorpay(options).open()`.
5. On success, Razorpay calls the `handler` callback with `razorpay_order_id`.
6. Frontend sends this to `POST /api/user/verify-razorpay`.
7. Backend fetches order status from Razorpay and updates appointment `payment: true`.

### The `receipt` trick
The `receipt` field in the Razorpay order is set to `appointmentId`. When verifying, `orderInfo.receipt` is used to find which appointment to update — eliminating the need for a separate order↔appointment mapping table.

---

## 7. Cloudinary Image Upload Pipeline

### Problem it solves
Store user and doctor profile images in the cloud without burdening the server with file storage.

### How it works
Two different upload methods are used:

**For admin adding a doctor** ([`adminController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/adminController.js#L39-L45)):
```javascript
const imageDataUri = `data:${image.mimetype};base64,${image.buffer.toString('base64')}`;
const uploadedImage = await cloudinary.uploader.upload(imageDataUri, { folder: 'doctor-appointment', resource_type: 'image' });
```
Converts the Multer buffer to a base64 data URI and uploads via `cloudinary.uploader.upload()`.

**For user profile update** ([`userController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/userController.js#L107-L116)):
```javascript
const uploadStream = cloudinary.uploader.upload_stream({ resource_type: 'image' }, callback);
uploadStream.end(imageFile.buffer);
```
Uses stream-based upload wrapped in a Promise — more memory-efficient for large files.

### Why two different methods
This appears to be an inconsistency rather than an intentional design decision. The stream-based approach is generally better for production as it doesn't require base64 encoding (which increases memory usage by ~33%).

---

## 8. Specialty Filtering with Normalization

### Problem it solves
Match doctors to specialties even when the URL parameter has different casing, spacing, or pluralization.

### How it works
- **File**: [`frontend/src/pages/Doctor.jsx`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/frontend/src/pages/Doctor.jsx#L15-L28)
```javascript
const normalizeSpeciality = (value = '') => value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/s$/, '')
```
- Converts to lowercase
- Trims whitespace
- Collapses multiple spaces
- Removes trailing 's' (to handle "Pediatricians" vs "Pediatrician")

### Limitation
The trailing 's' removal is naive — it would incorrectly modify specialties ending in 's' that aren't plural (though none exist in the current dataset).

---

## 9. Retry Logic with Exponential Backoff for AI APIs

### Problem it solves
Google Gemini API can return 429 (rate limit) or 503 (service unavailable) during high demand. The retry logic prevents the entire feature from failing on transient errors.

### How it works
- **Files**: [`aiController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/aiController.js#L36-L58) and [`chatbotController.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/controllers/chatbotController.js#L44-L64)
```javascript
let retries = 3;
let delay = 3000; // Start at 3 seconds
for (let i = 0; i <= retries; i++) {
    try {
        response = await ai.models.generateContent({...});
        break; // Success → exit loop
    } catch (apiError) {
        if (i < retries && (apiError.message.includes('503') || apiError.message.includes('429'))) {
            await new Promise(res => setTimeout(res, delay));
            delay += 2000; // Linear backoff: 3s → 5s → 7s
        } else {
            throw apiError;
        }
    }
}
```

### Details
- **Not truly exponential**: The backoff is linear (+2000ms per retry), not exponential (×2 per retry).
- **Max total wait**: 3s + 5s + 7s = 15 seconds before final failure.
- **Error detection**: Checks for '429' or '503' in the error message string — a simple but fragile approach.

### Alternative
True exponential backoff (delay × 2 each time) with jitter. Or use a library like `p-retry` or `axios-retry`.
