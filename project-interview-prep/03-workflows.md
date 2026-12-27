# 03 — Important Workflows

---

## Workflow 1: Appointment Booking (End-to-End)

This is the **core workflow** of the entire application and the most interview-relevant.

```mermaid
sequenceDiagram
    participant P as Patient (Browser)
    participant FE as React Frontend
    participant API as Express API
    participant AuthMW as authUser Middleware
    participant UC as userController
    participant DocDB as doctorModel (MongoDB)
    participant UserDB as userModel (MongoDB)
    participant ApptDB as appointmentModel (MongoDB)

    P->>FE: Selects doctor, date, time slot
    P->>FE: Clicks "Book an Appointment"
    FE->>FE: Check if token exists in context
    alt No token
        FE->>P: Toast warning + redirect to /login
    end
    FE->>API: POST /api/user/book-appointment<br/>{docId, slotDate, slotTime}<br/>Headers: {token: JWT}
    API->>AuthMW: Extract & verify JWT
    AuthMW->>AuthMW: decoded.id → req.body.userId
    AuthMW->>UC: next()
    UC->>DocDB: findById(docId).select('-password')
    DocDB-->>UC: docData
    UC->>UC: Check docData.available === true
    UC->>UC: Check slots_booked[slotDate] for slotTime
    alt Slot already booked
        UC-->>FE: {success: false, message: "Slot not available"}
    end
    UC->>UC: Push slotTime into slots_booked[slotDate]
    UC->>UserDB: findById(userId).select('-password')
    UserDB-->>UC: userData
    UC->>UC: Create appointment object with data snapshots
    UC->>ApptDB: new appointmentModel(data).save()
    UC->>DocDB: findByIdAndUpdate(docId, {slots_booked})
    UC-->>FE: {success: true, message: "Appointment Booked"}
    FE->>FE: getDoctorsData() to refresh
    FE->>P: Toast success + navigate to /my-appointments
```

### What triggers it?
Patient clicks "Book an appointment" button on the doctor's profile page (`Appointment.jsx`).

### Frontend behavior
1. `Appointment.jsx` generates available slots for the next 7 days using `getAvailableSlots()`.
2. Slots are 30-minute intervals: 10:00 AM → 1:00 PM, then 5:00 PM → 8:00 PM (lunch break 1–5 PM).
3. Already-booked slots (from `docInfo.slots_booked`) are excluded from the UI.
4. User selects a day tab, then a time slot, then clicks "Book an appointment".
5. If not logged in, redirected to `/login`.

### Backend processing
1. `authUser` middleware verifies JWT, injects `userId` into `req.body`.
2. `bookAppointment` controller fetches doctor data, validates availability.
3. Slot collision check: `slots_booked[slotDate].includes(slotTime)`.
4. If available, push time slot into the slots_booked object.
5. Fetch user data for snapshot.
6. Create appointment document with embedded snapshots of both user and doctor data.
7. Save appointment, then update doctor's `slots_booked` in MongoDB.

### Important failure/edge cases
- **Race condition**: Two users booking the same slot simultaneously — the code does NOT use transactions or atomic operations. Both could read the same `slots_booked`, both pass the check, and both book the same slot. → **This is a real bug** (see Challenges section).
- **Doctor marked unavailable after page load**: Frontend might show stale availability status.
- **Invalid docId**: No explicit ObjectId validation before `findById`.

---

## Workflow 2: AI Symptom Checker

```mermaid
sequenceDiagram
    participant P as Patient
    participant FE as SymptomChecker.jsx
    participant API as Express API
    participant AI as aiController
    participant GM as Google Gemini API

    P->>FE: Select symptoms (checkboxes)
    P->>FE: Click "Find Specialist"
    FE->>FE: Validate ≥1 symptom selected
    FE->>API: POST /api/ai/predict-specialist<br/>{symptoms: ["Fever", "Cough"]}
    API->>AI: predictSpecialist()
    AI->>AI: Join symptoms: "Fever, Cough"
    AI->>AI: Build constrained system prompt
    loop Retry up to 3 times (on 429/503)
        AI->>GM: generateContent({model, contents, config})
    end
    GM-->>AI: "General physician"
    AI->>AI: response.text.trim()
    AI-->>FE: {success: true, specialist: "General physician"}
    FE->>P: Display: "Our AI recommends: General physician"
    P->>FE: Click "Book Appointment with General physician"
    FE->>FE: navigate('/doctors/General physician')
    FE->>P: Filtered doctor list for that specialty
```

### How the AI prompt works
The system prompt gives Gemini a fixed list of **7 specialties** that map to actual specialties in the database:
- Cardiologist, Gastroenterologist, Dermatologist, Neurologist, Gynecologist, Pediatricians, General physician

Rules enforce: no extra text, no greetings, only return the exact string. This ensures the response can be used directly as a URL parameter for doctor filtering.

### Retry logic
- Retries up to 3 times on HTTP 429 (rate limit) or 503 (service unavailable).
- Backoff: starts at 3 seconds, increases by 2 seconds per retry (3s → 5s → 7s).
- On other errors, throws immediately.

### Failure/edge cases
- **AI returns an unexpected string**: The frontend would navigate to `/doctors/<unexpected>`, showing an empty doctor list (no crash, just no results).
- **All retries fail**: Returns `{success: false, message: "Error communicating with AI model"}`.
- **No symptoms selected**: Frontend-side validation prevents API call.

---

## Workflow 3: AI Medical Chatbot Interaction

```mermaid
sequenceDiagram
    participant P as Patient
    participant CB as Chatbot.jsx
    participant API as Express API
    participant CC as chatbotController
    participant DocDB as doctorModel (MongoDB)
    participant GM as Google Gemini API

    P->>CB: Click floating 💬 bubble
    CB->>CB: Open chat window
    P->>CB: Type "I need a skin doctor"
    CB->>CB: Add user message to messages state
    CB->>API: POST /api/chat/ask<br/>{message: "I need a skin doctor"}
    API->>CC: handleChat()
    CC->>DocDB: find({}).select('_id name speciality experience fee about available')
    DocDB-->>CC: Array of all doctors
    CC->>CC: Build system prompt with JSON.stringify(doctors)
    loop Retry up to 3 times (on 429/503)
        CC->>GM: generateContent({model, contents: systemPrompt})
    end
    GM-->>CC: "Based on your symptoms...\n1. [**Dr. X**](/appointment/dr-x)\n..."
    CC-->>CB: {success: true, reply: "...markdown..."}
    CB->>CB: Add model message to messages state
    CB->>CB: Render with ReactMarkdown
    CB->>CB: Custom 'a' component intercepts clicks
    P->>CB: Click doctor link
    CB->>CB: Check localStorage for token
    alt Not logged in
        CB->>P: Alert "Please login" → navigate to /login
    else Logged in
        CB->>P: navigate('/appointment/dr-x')
    end
```

### Key implementation details
1. **Doctor data injection**: Every chat request fetches ALL doctors from MongoDB and stringifies them into the system prompt. This means the AI always has current data — but it's an N+1-style pattern where every single chat message triggers a full database scan.
2. **Markdown rendering**: `react-markdown` with a custom `a` component that intercepts link clicks and uses React Router's `navigate()` instead of browser navigation.
3. **Session persistence**: Chat messages are stored in `sessionStorage` — they persist across page navigations but are cleared on tab close.
4. **No conversation history on backend**: The backend does NOT send previous messages to Gemini. Each request is stateless — only the current user message is sent. The AI has no memory of the conversation.

### Failure/edge cases
- **Doctor data is stale**: If a doctor is added/removed between messages, the next message will have updated data.
- **Large doctor dataset**: Injecting hundreds of doctor records into the prompt could exceed Gemini's context window.
- **AI hallucination**: Despite the prompt rules, the AI might occasionally generate links to non-existent doctors or misspell slugs.

---

## Workflow 4: Razorpay Payment Flow

```mermaid
sequenceDiagram
    participant P as Patient
    participant FE as MyAppointments.jsx
    participant API as Express API
    participant UC as userController
    participant RP as Razorpay SDK
    participant RPay as Razorpay Server
    participant ApptDB as appointmentModel

    P->>FE: Click "Pay Online" on an appointment
    FE->>API: POST /api/user/payment-razorpay<br/>{appointmentId}<br/>Headers: {token: JWT}
    API->>UC: paymentRazorpay()
    UC->>ApptDB: findById(appointmentId)
    UC->>UC: Validate: not null, not cancelled
    UC->>RP: razorpayInstance.orders.create({<br/>  amount: fee * 100,<br/>  currency: "INR",<br/>  receipt: appointmentId<br/>})
    RP->>RPay: Create order
    RPay-->>RP: order object
    RP-->>UC: order
    UC-->>FE: {success: true, order}
    FE->>FE: initPay(order)
    FE->>RPay: new Razorpay(options).open()
    RPay->>P: Payment popup (UPI/Card/NetBanking)
    P->>RPay: Complete payment
    RPay->>FE: handler callback with {razorpay_order_id, ...}
    FE->>API: POST /api/user/verify-razorpay<br/>{razorpay_order_id}
    API->>UC: verifyRazorpay()
    UC->>RP: razorpayInstance.orders.fetch(razorpay_order_id)
    RP->>RPay: Fetch order status
    RPay-->>RP: orderInfo
    UC->>UC: Check status === 'paid' OR 'created'
    UC->>ApptDB: findByIdAndUpdate(receipt, {payment: true})
    UC-->>FE: {success: true, message: "Payment Successful"}
    FE->>P: Refresh appointments list
```

### Important issue: Payment verification
**Current implementation**: The `verifyRazorpay` function accepts BOTH `status === 'paid'` AND `status === 'created'` — with a code comment saying this is for testing. In production, only `'paid'` should be accepted. The `'created'` status means the order was created but NOT yet paid, which means a user could potentially mark an appointment as paid without actually paying.

### Razorpay order receipt trick
The `receipt` field in the Razorpay order is set to the `appointmentId`. When verifying, the backend fetches the order from Razorpay and uses `orderInfo.receipt` to find which appointment to update. This is a clever way to link Razorpay orders back to appointments without an extra lookup table.

---

## Workflow 5: Admin Adds a Doctor

```mermaid
sequenceDiagram
    participant A as Admin
    participant AD as Admin Dashboard
    participant API as Express API
    participant AuthMW as authAdmin Middleware
    participant AC as adminController
    participant CL as Cloudinary
    participant DocDB as doctorModel

    A->>AD: Fill form (name, email, password, image, specialty, etc.)
    A->>AD: Click "Add Doctor"
    AD->>API: POST /api/admin/add-doctor<br/>multipart/form-data<br/>Headers: {atoken: JWT}
    API->>AuthMW: Verify admin JWT
    AuthMW->>AuthMW: jwt.verify → compare with ADMIN_EMAIL+ADMIN_PASSWORD
    AuthMW->>AC: next()
    Note over API: Multer middleware processes file upload
    AC->>AC: Validate all required fields
    AC->>AC: validator.isEmail(email)
    AC->>DocDB: findOne({email}) — duplicate check
    AC->>AC: validator.isStrongPassword(password)
    AC->>AC: bcrypt.genSalt(10) + bcrypt.hash(password)
    AC->>AC: Convert image buffer to base64 data URI
    AC->>CL: cloudinary.uploader.upload(dataUri, {folder, resource_type})
    CL-->>AC: {secure_url: "https://res.cloudinary.com/..."}
    AC->>DocDB: new doctorModel(data).save()
    AC-->>AD: {success: true, message: "Doctor added successfully"}
    AD->>A: Toast success
```

### Important details
- Password validation uses `validator.isStrongPassword()` — requires uppercase, lowercase, number, and symbol.
- Image is uploaded to Cloudinary in the `doctor-appointment` folder.
- The `date: Date.now()` field is used for sorting doctors by most recently added.
- Duplicate email check happens BEFORE the expensive bcrypt hash and Cloudinary upload — this is an optimization.

---

## Workflow 6: Redis Cache Flow (Doctor Listing)

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as Express API
    participant DC as doctorController
    participant Redis as Redis (Upstash)
    participant DB as MongoDB

    Note over FE: Any page load that calls getDoctorsData()

    FE->>API: GET /api/doctor/list
    API->>DC: doctorsList()
    DC->>DB: find().select('-password -email').sort({date: -1})
    Note right of DC: ⚠️ BUG: DB query runs BEFORE cache check
    DC->>Redis: GET 'all_doctors'
    alt Cache HIT
        Redis-->>DC: cached JSON string
        DC->>DC: JSON.parse(cachedDoctors)
        DC-->>FE: {success: true, doctors: [...]}
        Note right of DC: ⚡ Fast path
    else Cache MISS
        Redis-->>DC: null
        DC->>DC: Use already-fetched doctors from DB
        DC->>Redis: SETEX 'all_doctors' 3600 JSON.stringify(doctors)
        DC-->>FE: {success: true, doctors: [...]}
        Note right of DC: 🐌 Slow path (but DB query already happened)
    end

    Note over FE: Later: Admin toggles doctor availability

    FE->>API: POST /api/admin/change-availability {docId}
    API->>DC: changeAvailability()
    DC->>DB: findByIdAndUpdate(docId, {available: !current})
    DC->>Redis: DEL 'all_doctors'
    Note right of DC: 🌟 Cache Invalidation
    DC-->>FE: {success: true}
```

### Bug in current implementation
In `doctorControllers.js` → `doctorsList()`:
```javascript
const doctors = await doctorModel.find().select(['-password', '-email']).sort({ date: -1 })
const cachedDoctors = await redisClient.get('all_doctors');
```
The MongoDB query runs **BEFORE** the Redis cache check. This means **every request hits MongoDB regardless of whether the cache has data**. The performance benefit of caching is only the reduced data serialization and network transfer — the database load is NOT reduced.

**How it should be**: Check Redis FIRST, and only query MongoDB on a cache miss.
