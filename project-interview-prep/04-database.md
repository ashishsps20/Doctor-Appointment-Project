# 04 — Database

---

## Overview

- **Database**: MongoDB (Atlas — cloud-hosted)
- **ODM**: Mongoose 8
- **Database Name**: `healthcare`
- **Collections**: 3 — `users`, `doctors`, `appointments`

---

## Schema Diagram

```mermaid
erDiagram
    USER {
        ObjectId _id PK
        String name "required"
        String email "required, unique"
        String password "required, hashed"
        String image "default: empty"
        Object address "default: {line, line2}"
        String gender "default: Not Selected"
        String dob "default: Not Selected"
        String phone "default: 0000000000"
    }

    DOCTOR {
        ObjectId _id PK
        String name "required"
        String email "required, unique"
        String password "required, hashed"
        String image "required, Cloudinary URL"
        String speciality "required"
        String degree "required"
        String experience "required"
        String about "required"
        Boolean available "default: true"
        Number fee "required"
        Object address "required"
        Number date "required, timestamp"
        Object slots_booked "default: {}, minimize: false"
    }

    APPOINTMENT {
        ObjectId _id PK
        String userId "required"
        String docId "required"
        String slotDate "required, format: d_m_yyyy"
        String slotTime "required, format: HH:MM AM/PM"
        Object userData "required, snapshot"
        Object docData "required, snapshot"
        Number amount "required"
        Number date "required, timestamp"
        Boolean cancelled "default: false"
        Boolean payment "default: false"
        Boolean isCompleted "default: false"
    }

    USER ||--o{ APPOINTMENT : "books (via userId)"
    DOCTOR ||--o{ APPOINTMENT : "receives (via docId)"
```

---

## Collection: `users`

**File**: [`backend/models/userModel.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/models/userModel.js)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `_id` | ObjectId | auto | auto | Primary key |
| `name` | String | ✅ | — | Full name |
| `email` | String | ✅ (unique) | — | Login identifier, validated with `validator.isEmail()` |
| `password` | String | ✅ | — | bcrypt hashed (salt=10) |
| `image` | String | ❌ | `""` | Cloudinary URL after profile update |
| `address` | Object | ❌ | `{line: '', line2: ''}` | Free-form, no sub-schema validation |
| `gender` | String | ❌ | `"Not Selected"` | |
| `dob` | String | ❌ | `"Not Selected"` | Stored as string, not Date |
| `phone` | String | ❌ | `"0000000000"` | No format validation |

### Design decisions
- **`address` as Object (not sub-document)**: Uses `type: Object` without a nested Mongoose schema. This means Mongoose does NOT validate the structure of address. The frontend sends `{line1, line2}`, but the schema default is `{line, line2}` — note the inconsistency (`line` vs `line1`).
- **`dob` as String**: Stored as a string (e.g., `"2000-01-15"`) instead of a Date type. This simplifies frontend handling but prevents date-based queries.
- **No timestamps**: No `createdAt`/`updatedAt` fields (Mongoose `timestamps: true` not enabled).

---

## Collection: `doctors`

**File**: [`backend/models/doctorModel.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/models/doctorModel.js)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `_id` | ObjectId | auto | auto | Primary key |
| `name` | String | ✅ | — | Doctor's full name |
| `email` | String | ✅ (unique) | — | Login identifier |
| `password` | String | ✅ | — | bcrypt hashed |
| `image` | String | ✅ | — | Cloudinary URL |
| `speciality` | String | ✅ | — | e.g., "Cardiologist", "Dermatologist" |
| `degree` | String | ✅ | — | e.g., "MBBS", "MD" |
| `experience` | String | ✅ | — | e.g., "5 Years" (stored as String, not Number) |
| `about` | String | ✅ | — | Bio description |
| `available` | Boolean | ❌ | `true` | Toggleable by admin |
| `fee` | Number | ✅ | — | Consultation fee in INR |
| `address` | Object | ✅ | — | `{line1, line2}` — no sub-schema |
| `date` | Number | ✅ | — | `Date.now()` — when doctor was added |
| `slots_booked` | Object | ❌ | `{}` | Dynamic object: `{"d_m_yyyy": ["10:00 AM", "10:30 AM"]}` |

### Design decisions
- **`slots_booked` as dynamic Object**: This is the most interesting schema decision. Instead of a separate collection or array of references, booked slots are stored directly on the doctor document as a nested object where keys are date strings and values are arrays of time strings.
  - **Why**: Fast O(1) lookup by date, no joins needed, simple to update.
  - **Trade-off**: The object grows unboundedly over time. Old dates are never cleaned up. This could lead to very large documents.
  - **`minimize: false`**: Mongoose option that prevents removing empty objects. Without this, `{}` would be stripped on save, breaking the slot-checking logic.

- **`experience` as String**: Stored as "5 Years" instead of a Number. This prevents sorting doctors by experience numerically.

- **`date` as Number**: A Unix timestamp for sorting purposes. Not a Date type.

---

## Collection: `appointments`

**File**: [`backend/models/appointmentModel.js`](file:///c:/Users/ravik/OneDrive/Desktop/Doctor%20appointment%20system/Doctor-Appointment-Project/backend/models/appointmentModel.js)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `_id` | ObjectId | auto | auto | Primary key |
| `userId` | String | ✅ | — | References User._id (stored as String, not ObjectId) |
| `docId` | String | ✅ | — | References Doctor._id (stored as String, not ObjectId) |
| `slotDate` | String | ✅ | — | Format: `"d_m_yyyy"` (e.g., "15_3_2026") |
| `slotTime` | String | ✅ | — | Format: `"10:00 AM"` |
| `userData` | Object | ✅ | — | **Full snapshot** of user at booking time |
| `docData` | Object | ✅ | — | **Full snapshot** of doctor at booking time (minus slots_booked) |
| `amount` | Number | ✅ | — | `docData.fee` at booking time |
| `date` | Number | ✅ | — | `Date.now()` — booking timestamp |
| `cancelled` | Boolean | ❌ | `false` | |
| `payment` | Boolean | ❌ | `false` | Set to `true` after successful Razorpay payment |
| `isCompleted` | Boolean | ❌ | `false` | Set by doctor |

### Design decisions
- **Data snapshots** (`userData`, `docData`): Full copies of user and doctor data are embedded in each appointment. This is a deliberate denormalization:
  - **Why**: If a doctor changes their fee or name later, the appointment record still shows the correct data at booking time.
  - **Trade-off**: Significantly increases document size. Every appointment contains a full copy of both user and doctor data.
  
- **`userId` and `docId` as String, not ObjectId ref**: The appointment model does NOT use Mongoose's `ref` + `populate()` pattern. Instead, IDs are stored as plain strings and full data is snapshotted. This means you can't use Mongoose population — but you don't need to since the data is already embedded.

- **`slotDate` as custom string format**: Uses `"d_m_yyyy"` format (e.g., `"3_10_2026"`) instead of a proper Date type. This format is used as a key in the doctor's `slots_booked` object.
  - **Issue**: Non-standard format makes date-range queries impossible with MongoDB. You can't query "all appointments in October 2026" without parsing strings.

---

## Important Queries in the Codebase

| Operation | Query | File | Notes |
|---|---|---|---|
| Get all doctors (public) | `doctorModel.find().select('-password -email').sort({date: -1})` | doctorControllers.js:37 | Returns all doctors without sensitive fields, newest first |
| Get all doctors (admin) | `doctorModel.find().select('-password').sort({date: -1})` | adminController.js:99 | Admin gets emails but not passwords |
| Book appointment — check slot | `docData.slots_booked[slotDate].includes(slotTime)` | userController.js:148 | In-memory check after fetching doctor |
| List user appointments | `appointmentModel.find({userId})` | userController.js:195 | Fetches ALL appointments for a user (no pagination) |
| Admin dashboard stats | `doctorModel.find({})` + `userModel.find({})` + `appointmentModel.find({})` | adminController.js:154-156 | **Fetches ALL documents** from 3 collections to count them |
| Doctor earnings | `appointmentModel.find({docId})` + in-memory sum | doctorControllers.js:145-152 | Fetches all appointments, sums in JavaScript |

---

## Database Problems Identified

### 1. No Indexes (Beyond Default `_id` and `email` unique)
- `appointmentModel` has no index on `userId` or `docId`. As appointments grow, queries like `find({userId})` and `find({docId})` become full collection scans.
- **Recommendation**: Add compound indexes on `{userId, cancelled}` and `{docId, cancelled}`.

### 2. Unbounded `slots_booked` Growth
- The `slots_booked` object on doctor documents grows with every booking and is never cleaned up. After a year, a busy doctor could have 365+ date keys, each with multiple time slots.
- **Recommendation**: Run a periodic cleanup job to remove past dates, or move slot tracking to a separate collection.

### 3. Full Collection Scans for Dashboard
- `adminDashboard` calls `find({})` on all three collections to get counts. This should use `countDocuments()` instead of fetching all documents just to check `.length`.
- **Recommendation**: Use `doctorModel.countDocuments()`, `userModel.countDocuments()`, `appointmentModel.countDocuments()`.

### 4. No Pagination
- `listAppointments`, `allDoctors`, `appointmentsAdmin`, `appointmentsDoctor` all return ALL records without pagination.
- **Recommendation**: Implement cursor-based or skip/limit pagination.

### 5. `userId`/`docId` Stored as String, Not ObjectId
- Appointment references are stored as plain strings. This loses the benefits of MongoDB's ObjectId type (ordering, uniqueness guarantee, binary storage efficiency).
- Can't use Mongoose `populate()` for joins.

### 6. No Data Validation on `address`
- Both user and doctor `address` fields use `type: Object` without schema validation. Any arbitrary JSON can be stored.

### 7. Race Condition on Slot Booking
- The booking flow reads `slots_booked`, checks in memory, and writes back. Two concurrent requests could both read the same state, both pass the check, and both write — resulting in a double booking.
- **Recommendation**: Use MongoDB's `$push` with a `$nin` condition in a single atomic update, or use optimistic locking.

### 8. `date` vs `slotDate` Confusion
- The `date` field (Number) is the booking timestamp, while `slotDate` (String) is the appointment date. The naming is confusing and the date format is non-standard.

### 9. Appointment Soft Delete Only
- Cancelled appointments set `cancelled: true` but remain in the collection forever. No archival strategy. The `slots_booked` slot IS properly freed on cancellation.
