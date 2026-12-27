# 01 — Project Overview

---

## Problem

**What problem does the project solve?**

Patients struggle to find the right doctor for their symptoms, check doctor availability, and book appointments — all from a single platform. Traditional hospital systems require phone calls or in-person visits just to schedule a consultation, which wastes time for both patients and healthcare providers.

**Who are the intended users?**

1. **Patients** — who need to find doctors, check availability, book appointments, and pay online.
2. **Doctors** — who need to manage their appointments, mark them complete, and view earnings.
3. **Hospital Admins** — who need to manage the doctor panel (add/remove doctors, view all appointments, monitor dashboard metrics).

**Why is the problem useful/interesting?**

Healthcare appointment booking is a real-world, high-impact domain. This project adds a differentiating layer by integrating **AI-powered features** (Symptom Checker + Medical Chatbot) powered by Google Gemini, which go beyond basic CRUD and demonstrate prompt engineering, API resilience, and deep frontend–backend integration.

---

## Solution

The project is a **full-stack MERN (MongoDB, Express, React, Node.js) web application** with:

- A **Patient Frontend** (React + Vite) for browsing doctors, booking appointments, paying via Razorpay, and using AI tools.
- A **separate Admin/Doctor Dashboard** (React + Vite) for managing doctors, appointments, and viewing analytics.
- A **RESTful Backend API** (Node.js + Express) that handles authentication, business logic, payment processing, AI integration, and caching.
- **MongoDB** as the primary database.
- **Redis (Upstash)** for caching doctor listing data.
- **Google Gemini AI** for a Symptom Checker and a context-aware Medical Chatbot.
- **Cloudinary** for doctor profile image storage.
- **Razorpay** for online payment processing.

---

## 30-Second Explanation

> "I built a full-stack Doctor Appointment System using the MERN stack. Patients can browse doctors by specialty, book appointment slots, and pay online via Razorpay. What makes it unique is the AI integration — I built an AI Symptom Checker that uses Google Gemini to predict which specialist a patient should visit based on their symptoms, and an AI Medical Chatbot that has real-time context of all doctors in the database and can recommend available doctors with direct booking links. The system has three roles — Patient, Doctor, and Admin — each with their own authenticated dashboard. I also implemented Redis caching for the doctor listing API and deployed the full system on Vercel and Render."

---

## 1-Minute Explanation

> "I built a full-stack healthcare appointment booking system using React, Node.js, Express, and MongoDB.
>
> On the patient side, users can register, browse doctors filtered by specialty, view doctor profiles, select available time slots, book appointments, and pay online via Razorpay integration. The slot availability system checks the next 7 days and generates 30-minute time slots while excluding lunch hours and already-booked slots.
>
> What differentiates this project is the AI integration. I built two AI features using Google Gemini. First, a Symptom Checker — the patient selects symptoms from a predefined list, the backend sends them to Gemini with a constrained system prompt that limits responses to only the specialties we actually have in our database, and the patient is then routed to the filtered doctor listing for that specialty. Second, an AI Medical Chatbot — this is a floating chat widget where the backend fetches all doctor records from MongoDB and injects them into Gemini's system prompt so the AI can recommend real, available doctors. The chatbot returns doctor names as clickable Markdown links that navigate directly to the booking page using React Router.
>
> On the backend, I implemented JWT-based role authentication with three separate middleware for patients, doctors, and admins. Doctor images are uploaded to Cloudinary using Multer for in-memory buffer handling. I added Redis caching on the doctor listing endpoint with automatic cache invalidation when availability changes.
>
> There's also a separate Admin Dashboard React app where admins can add doctors, manage appointments, and view dashboard analytics. Doctors have their own panel for managing appointments and viewing earnings.
>
> The system is deployed with the frontend on Vercel and the backend on Render."

---

## Tech Stack

| Technology | Where Used | Why Chosen | Alternative |
|---|---|---|---|
| **React 19** (Vite) | Patient Frontend + Admin Dashboard | Fast development with component-based architecture; Vite provides blazing-fast HMR and build times | Next.js (SSR), Angular, Vue |
| **Tailwind CSS 4** | All frontend styling | Utility-first, rapid UI development without context-switching to CSS files | Bootstrap, Material UI, vanilla CSS |
| **Node.js + Express 5** | Backend API server | Non-blocking I/O ideal for API-heavy app; JavaScript across the full stack | Django (Python), Spring Boot (Java) |
| **MongoDB** (Atlas) | Primary database | Flexible document model suits varying doctor/user/appointment schemas; no rigid migrations | PostgreSQL, MySQL |
| **Mongoose 8** | ODM for MongoDB | Schema validation, middleware, type casting over raw MongoDB driver | Native MongoDB driver, Prisma |
| **Redis** (Upstash) | Caching doctor listing API | Sub-millisecond reads to reduce DB load on frequently-accessed endpoint | Node-cache (in-memory), Memcached |
| **JWT** (jsonwebtoken) | Authentication tokens | Stateless auth — no server-side session storage needed; works well with REST APIs | Session-based auth (express-session), OAuth2 |
| **bcrypt** | Password hashing | Industry-standard adaptive hashing; salt rounds make brute-force impractical | Argon2, scrypt |
| **Cloudinary** | Doctor profile image storage | Cloud-based image CDN with transformation APIs; avoids storing files on server | AWS S3 + CloudFront, Firebase Storage |
| **Multer** | File upload handling | Middleware for multipart/form-data; memory storage avoids disk I/O on server | Formidable, Busboy |
| **Razorpay** | Payment gateway | Popular in India, simple SDK integration, supports UPI/cards/net banking | Stripe, PayPal, Cashfree |
| **Google Gemini 3.5 Flash** | AI Symptom Checker + Medical Chatbot | Fast, cost-effective LLM with good instruction-following for constrained responses | OpenAI GPT-4, Anthropic Claude |
| **react-markdown** | Rendering AI chatbot responses | Parses Markdown from Gemini into clickable React components with custom link handlers | dangerouslySetInnerHTML, marked.js |
| **react-toastify** | Toast notifications | Pre-built notification system; simple API for success/error/warning toasts | Sonner, custom toast component |
| **Axios** | HTTP client (frontend) | Promise-based, interceptors, cleaner API than fetch for complex requests | Native fetch API |

---

## Major Features

### 1. User Registration & Authentication
Three-role JWT authentication (Patient, Doctor, Admin). Passwords hashed with bcrypt (salt rounds = 10). Tokens stored in localStorage on the frontend.

### 2. Browse Doctors by Specialty
Doctors listed with specialty filter sidebar. Data fetched from backend with Redis caching (1-hour TTL). Doctors matched by normalized specialty strings.

### 3. Appointment Booking with Slot Management
Frontend generates 30-minute time slots for the next 7 days (10 AM–8 PM, excluding 1–5 PM lunch break). Already-booked slots are excluded by checking the doctor's `slots_booked` object. On booking, a data snapshot of both user and doctor is saved into the appointment document.

### 4. Online Payment via Razorpay
After booking, patients can pay via Razorpay checkout popup. Backend creates a Razorpay order, frontend opens the payment modal, and on success the backend verifies the order status and marks the appointment as paid.

### 5. AI Symptom Checker
Patient selects symptoms from a predefined checkbox list. Backend sends symptoms to Gemini with a constrained system prompt that ONLY allows responses from the exact specialties in the system. Patient is then navigated to the filtered doctor list for that specialty.

### 6. AI Medical Chatbot
Floating chat widget on every page. Backend fetches ALL doctor records and injects them as JSON into Gemini's system prompt. The AI returns doctor names as Markdown links formatted as `/appointment/{slug}`. Frontend renders these with `react-markdown` using custom link components that navigate via React Router — checking auth state first.

### 7. Doctor Dashboard
Doctors can log in, view their appointments, mark them as completed or cancelled, view total earnings, and update their profile (fee, address, availability).

### 8. Admin Dashboard
Admin can log in, add new doctors (with image upload to Cloudinary), toggle doctor availability (with Redis cache invalidation), view all appointments, cancel appointments, and see dashboard metrics (total doctors, patients, appointments, latest 5 appointments).

### 9. Profile Management
Patients can update their profile including name, phone, DOB, gender, address, and profile picture (uploaded to Cloudinary).

### 10. Dark Mode
Theme toggling persisted to localStorage. Both frontend and admin dashboard support dark mode via CSS custom properties and `data-theme` attribute.

### 11. Redis Caching with Cache Invalidation
The `GET /api/doctor/list` endpoint checks Redis first. On cache miss, it queries MongoDB and caches the result for 1 hour. When admin toggles doctor availability, the cache key `all_doctors` is deleted — ensuring the next request fetches fresh data.
