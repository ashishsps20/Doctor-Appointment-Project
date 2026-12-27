# 02 — Architecture

---

## High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph Clients
        PF["Patient Frontend\n(React + Vite)\nVercel"]
        AD["Admin/Doctor Dashboard\n(React + Vite)\nVercel"]
    end

    subgraph Backend["Backend Server (Node.js + Express)\nRender"]
        MW["Middleware Layer\nauthUser / authAdmin / authDoctor\nmulter"]
        RT["Routes\nuserRoute / adminRoute / doctorRoute\naiRoute / chatbotRoute"]
        CT["Controllers\nuserController / adminController\ndoctorController / aiController\nchatbotController"]
    end

    subgraph "External Services"
        DB[(MongoDB Atlas\nPrimary Database)]
        RD[(Redis / Upstash\nCache Layer)]
        CL[Cloudinary\nImage CDN]
        RP[Razorpay\nPayment Gateway]
        GM[Google Gemini API\nAI/LLM]
    end

    PF -->|REST API\nHTTP + JWT| MW
    AD -->|REST API\nHTTP + JWT| MW
    MW --> RT --> CT
    CT -->|Mongoose| DB
    CT -->|get/set/del| RD
    CT -->|upload_stream| CL
    CT -->|orders.create\norders.fetch| RP
    CT -->|generateContent| GM
```

---

## Component Responsibilities

### 1. Patient Frontend (React + Vite)
- **Location**: `frontend/`
- **Deployed on**: Vercel
- **Responsibilities**:
  - User registration, login, profile management
  - Browse and filter doctors by specialty
  - View doctor details and available time slots
  - Book appointments and make payments (Razorpay checkout)
  - AI Symptom Checker page
  - AI Medical Chatbot floating widget
  - Dark/light theme toggle
- **State Management**: React Context API (`AppContext`)
- **Key Libraries**: axios, react-router-dom, react-toastify, react-markdown, tailwindcss

### 2. Admin/Doctor Dashboard (React + Vite)
- **Location**: `admin/`
- **Deployed on**: Vercel
- **Responsibilities**:
  - Admin login + Doctor login (same app, different views)
  - Admin: Add doctors, view doctor list, toggle availability, view all appointments, cancel appointments, dashboard analytics
  - Doctor: View own appointments, mark complete/cancel, view earnings, update profile
- **State Management**: React Context API (`AdminContext`, `DoctorContext`, `AppContext`)
- **Key Libraries**: axios, react-router-dom, react-toastify, tailwindcss

### 3. Backend API Server (Node.js + Express)
- **Location**: `backend/`
- **Deployed on**: Render
- **Entry point**: `server.js`
- **Responsibilities**:
  - RESTful API serving both frontend apps
  - JWT-based authentication with role-based middleware
  - Business logic for appointments, payments, profiles
  - AI integration (Symptom Checker + Chatbot)
  - Image upload pipeline (Multer → Cloudinary)
  - Redis cache management
- **Structure**:
  ```
  server.js → routes → middleware → controllers → models → database
  ```

### 4. MongoDB Atlas (Database)
- **Responsibilities**: Primary persistent storage for users, doctors, appointments
- **Connection**: Mongoose ODM via `config/mongoose.js`
- **Database name**: `healthcare`

### 5. Redis / Upstash (Cache)
- **Responsibilities**: Cache the doctor listing response to reduce MongoDB load
- **Key**: `all_doctors` with 1-hour TTL
- **Connection**: `config/redis.js` using the `redis` npm package
- **Cache invalidation**: On doctor availability change, `all_doctors` key is deleted

### 6. Cloudinary (Image Storage)
- **Responsibilities**: Store doctor profile images and user profile images
- **Connection**: `config/cloudinary.js`
- **Upload method**: Stream-based upload using `cloudinary.uploader.upload_stream()` (doctors) and data URI upload (admin add-doctor)

### 7. Razorpay (Payment Gateway)
- **Responsibilities**: Create payment orders, process payments, verify payment status
- **Connection**: Razorpay SDK instance in `userController.js`
- **Currency**: INR (configured via env variable)

### 8. Google Gemini API (AI/LLM)
- **Responsibilities**: Power the Symptom Checker (predict specialist) and Medical Chatbot (context-aware doctor recommendations)
- **Connection**: `config/gemini.js` using `@google/genai` SDK
- **Model**: `gemini-3.5-flash`

---

## How Components Communicate

| Source → Destination | Protocol | Auth Mechanism | Data Format |
|---|---|---|---|
| Patient Frontend → Backend | HTTP REST | JWT in `token` header or `Authorization: Bearer` | JSON |
| Admin Dashboard → Backend | HTTP REST | JWT in `atoken` header or `Authorization: Bearer` | JSON |
| Doctor Dashboard → Backend | HTTP REST | JWT in `dtoken` header or `Authorization: Bearer` | JSON |
| Backend → MongoDB | TCP (Mongoose) | Connection string with credentials | BSON |
| Backend → Redis | TLS (rediss://) | URL with credentials | String (JSON.stringify) |
| Backend → Cloudinary | HTTPS | API Key + Secret | Multipart / Data URI |
| Backend → Razorpay | HTTPS | Key ID + Key Secret | JSON |
| Backend → Gemini | HTTPS | API Key | JSON |

---

## Request/Response Flow (Typical)

```mermaid
sequenceDiagram
    participant User as Patient Browser
    participant FE as React Frontend
    participant API as Express Backend
    participant MW as Auth Middleware
    participant CTRL as Controller
    participant DB as MongoDB
    participant Cache as Redis

    User->>FE: Click "Book Appointment"
    FE->>API: POST /api/user/book-appointment<br/>{docId, slotDate, slotTime}<br/>Headers: {token: JWT}
    API->>MW: authUser middleware
    MW->>MW: Verify JWT, extract userId
    MW->>CTRL: req.body.userId = decoded.id
    CTRL->>DB: findById(docId) — get doctor
    CTRL->>CTRL: Check availability & slot
    CTRL->>DB: findById(userId) — get user
    CTRL->>DB: Save new appointment
    CTRL->>DB: Update doctor slots_booked
    CTRL->>API: {success: true}
    API->>FE: JSON response
    FE->>User: Toast: "Appointment Booked"
```

---

## Important Architectural Decisions

### 1. Separate Frontend Apps (Patient vs Admin)
The patient-facing app and the admin/doctor dashboard are **two independent React applications** with their own `package.json`, build processes, and deployments. This provides:
- **Separation of concerns** — different UIs for different user roles
- **Independent deployment** — patient app can be updated without affecting admin
- **Security** — admin routes/components are never shipped to patient browsers

### 2. Monolithic Backend
A single Express server handles all three roles (patient, doctor, admin). This is appropriate for the project's scale but would need to be split into microservices at higher scale.

### 3. Stateless Authentication (JWT)
No server-side sessions. JWTs are verified on every request via middleware. This allows horizontal scaling without session affinity.

### 4. Data Snapshots in Appointments
When an appointment is booked, the current user data and doctor data are **copied (snapshotted)** into the appointment document. This ensures that if a doctor later changes their name or fee, the historical appointment record remains accurate.

### 5. Redis as a Read-Through Cache
Redis is used only for the doctor listing endpoint. It's not a write-through cache — the pattern is: check Redis → if miss, query MongoDB → store in Redis with TTL. Cache is explicitly invalidated on writes (availability change).

---

## Current Limitations

1. **No WebSocket/real-time updates** — Appointment status changes require page refresh or re-fetch.
2. **Single-server backend** — No load balancing or horizontal scaling.
3. **No rate limiting** — API endpoints (especially AI endpoints) have no rate limits.
4. **No automated testing** — No unit tests, integration tests, or E2E tests.
5. **CORS is fully open** — `app.use(cors())` allows all origins.
6. **Admin credentials in .env** — Hardcoded single admin account (no admin registration).
7. **No email/SMS notifications** — No appointment confirmation or reminder notifications.
8. **Chatbot is stateless on the backend** — Each chatbot request has no conversation history context; only the current message is sent to Gemini.

---

## "How I Would Explain This Architecture on a Whiteboard"

### Step-by-Step Whiteboard Explanation:

1. **Draw two boxes at the top**: "Patient Frontend (React)" and "Admin Dashboard (React)" — both deployed on Vercel.

2. **Draw a single box in the middle**: "Node.js + Express API Server" — deployed on Render. Label it with "JWT Auth Middleware" on the entry arrow.

3. **Draw arrows from both frontends to the backend**, labeled "REST API (HTTPS + JWT)".

4. **Below the backend, draw the database**: "MongoDB Atlas" — label with "Users, Doctors, Appointments collections".

5. **To the right of the backend, draw external services**:
   - "Redis (Upstash)" — label: "caches doctor list, 1hr TTL"
   - "Cloudinary" — label: "doctor/user profile images"
   - "Razorpay" — label: "payment orders + verification"
   - "Google Gemini" — label: "Symptom Checker + Chatbot"

6. **Explain the auth flow**: "There are 3 types of JWT tokens — one for patients (userId), one for doctors (docId), and one for admin (email+password concatenation). Each has its own middleware that verifies the token and injects the identity into req.body."

7. **Highlight the most interesting part**: "The AI chatbot injects live doctor data from MongoDB into Gemini's system prompt, so the AI only recommends doctors that actually exist in our database — preventing hallucinations. The responses contain Markdown links that the frontend renders as clickable React Router navigation links."

8. **Mention caching**: "The doctor listing API uses Redis as a read-through cache with a 1-hour TTL. When admin changes availability, the cache key is explicitly deleted so the next request gets fresh data."
