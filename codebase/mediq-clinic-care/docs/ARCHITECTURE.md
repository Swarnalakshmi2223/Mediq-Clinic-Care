# MediQ — System Architecture

> **Status Legend:**  
> - **[IMPLEMENTED]** — Built and verified in this repository  
> - **[PLANNED]** — Scheduled in upcoming implementation phases  
> - **[PROPOSED / TARGET]** — Target production / hackathon architecture documented for deployment & legacy integration

## 1. High-Level Overview

MediQ is a cross-platform (Web, Android, iOS) clinic queue, appointment, prescription, lab-report, and follow-up management system serving exactly **four roles**:

1. **Patient**
2. **Doctor**
3. **Clinic Staff** (handles front-desk check-in, rescheduling assistance, AND all laboratory test/report workflows — no fifth Laboratory Staff role)
4. **Admin**

All application source code lives under `codebase/mediq-clinic-care/`:
- `codebase/mediq-clinic-care/frontend/` — Expo + React Native + Expo Router + React Native Web (TypeScript)
- `codebase/mediq-clinic-care/web-mfe/` — Independently deployable Vite federated web shell & clinical/role MFE remotes (`Queue & Booking`, `Prescriptions`, `Lab Reports`, `Patient`, `Doctor`, `Clinic Staff`, `Admin`)
- `codebase/mediq-clinic-care/backend/` — Node.js + Express + TypeScript Backend-for-Frontend (BFF) REST API (`/api/v1`) + Socket.IO server

```mermaid
flowchart LR
  subgraph Clients["Cross-Platform Clients (codebase/mediq-clinic-care/frontend)"]
    WEB["Expo Web"]
    MOB["Android & iOS (Expo)"]
  end

  subgraph BFF["Backend / BFF (codebase/mediq-clinic-care/backend)"]
    API["Express REST API (/api/v1)"]
    WS["Socket.IO Server (Role/User Rooms)"]
    JOBS["Reminder & Outbox Worker"]
    AI["AI Lab Explanation Adapter"]
    STORE["File Storage Adapter (Local / S3)"]
  end

  subgraph Persistence["Dual Persistence"]
    PG[("PostgreSQL 18 + Prisma\n(Authoritative Relational Core)")]
    MG[("MongoDB + Mongoose\n(Reports Metadata, Notifications, Adherence & Audit Payloads)")]
  end

  subgraph Infra["Supporting Infrastructure"]
    RD[("Redis\n(Queue Snapshots, Availability Cache, BullMQ)")]
    KF["Kafka / Outbox Event Bus\n(Domain Events)"]
  end

  WEB & MOB <-->|"HTTPS / JWT + Socket.IO"| BFF
  API --> PG
  API --> MG
  API <--> RD
  API -->|"Transactional Outbox"| PG
  JOBS --> PG
  JOBS --> MG
  JOBS <--> RD
  JOBS --> KF
  API --> AI
  API --> STORE
```

---

## 2. Database Ownership & Cross-DB Consistency

MediQ uses PostgreSQL and MongoDB without duplicating authoritative state independently:

### PostgreSQL (Prisma) — Authoritative System of Record
- `User`, `PatientProfile`, `DoctorProfile`, `StaffProfile`
- `Clinic`, `Department`, `DoctorDepartment`
- `DoctorSchedule`, `DoctorAvailabilityEvent`, `BreakInterval`
- `Appointment`, `AppointmentStatusHistory`, `QueueToken`, `QueueState`
- `Consultation`
- `Prescription`, `PrescriptionItem`, `MedicineSchedule`
- `LabRequest`
- `FollowUpRecommendation`
- `OutboxEvent` (transactional outbox for reliable event publication)

### MongoDB (Mongoose) — Document, Delivery & Telemetry Store
- `LabReportDocument`: parsed report markers/reference ranges, private file pointer (`storageKey`, `mimeType`, `sizeBytes`), AI explanation text, model/provider metadata, generation timestamp, disclaimer acknowledgment (`labRequestId` references PostgreSQL `LabRequest.id`).
- `NotificationRecord`: user-targeted notification inbox items (`userId` references PostgreSQL `User.id`) and per-channel delivery attempt logs (`NotificationDelivery`).
- `MedicineDoseLog`: patient dose adherence events (`Taken`, `Missed`, `Skipped`, optional patient note, `medicineScheduleId` & `patientId` reference PostgreSQL IDs).
- `AuditEventPayload`: structured audit entries (`actorId`, `actorRole`, `action`, `entityType`, `entityId`, sanitized diff/context, `createdAt`).

### Consistency & Failure Recovery Strategy
1. **Atomic Booking & Token Sequence**: Appointment slot reservation and daily doctor-scoped queue token generation execute inside a PostgreSQL `SERIALIZABLE` / row-locked transaction (`SELECT ... FOR UPDATE` or unique constraint on `(doctorId, slotStartUtc)` + unique `(doctorId, queueDate, tokenSequence)`) so two concurrent bookings never receive the same slot or token.
2. **Transactional Outbox**: Domain events (`appointment.booked`, `doctor.availability.changed`, `queue.updated`, `prescription.created`, `lab.report.ready`, `medicine.reminder.due`, etc.) are written to `OutboxEvent` in the same PostgreSQL transaction as the state mutation. An outbox dispatcher publishes to Kafka (when enabled) and in-process Socket.IO / MongoDB notification handlers with idempotency keys (`eventId`). If Kafka is offline, events remain safely persisted in `OutboxEvent` and retry with exponential backoff without failing core clinical mutations.
3. **Cache Invalidation (Redis)**: Queue snapshots and doctor availability/slot caches in Redis are invalidated immediately upon booking, check-in, queue transition, or doctor availability updates; if Redis is unavailable, the backend gracefully falls back to PostgreSQL queries.

---

## 3. Queue Waiting-Time & Emergency Delay Model

- **Queue Scoping**: Scoped per `(clinicId, doctorId, serviceDate)`.
- **Waiting-Time Formula**:
  $$\text{EstimatedWaitMinutes} = \max(0, \text{PatientsAhead}) \times \text{AvgConsultationMinutes} + \text{ActiveBreakOrEmergencyRemainingMinutes}$$
  where `AvgConsultationMinutes` is a rolling average of completed consultations for that doctor (defaulting to the doctor's configured `slotDurationMinutes`, e.g., 15–20 min, clamped to realistic bounds).
- **Emergency / Break Handling**:
  - Original confirmed `scheduledStart` is **never overwritten** by an availability delay.
  - Revised estimated consultation time (`estimatedStartAt`) is computed and stored separately.
  - Notifications are sent **only** to affected upcoming patients, without exposing private clinical/personal details of the doctor.
  - Repeated notifications are suppressed unless the estimated time changes materially (`>= 5` minutes) or status transitions (e.g., doctor resumes).
  - If an accurate return time is unavailable, the UI displays `"Time being updated"`.

---

## 4. Modular Frontend & MFE Strategy

- **Implemented Approach**: The frontend under `codebase/mediq-clinic-care/frontend/` is a unified Expo + React Native + Expo Router TypeScript codebase supporting **Web, Android, and iOS** from a single shared codebase so mobile builds are never broken by web-only bundlers.
- **Module Boundaries**: Features are isolated into clean domain modules (`src/features/auth`, `src/features/appointments`, `src/features/queue`, `src/features/availability`, `src/features/prescriptions`, `src/features/labs`, `src/features/followups`, `src/features/admin`, `src/features/staff`) sharing a canonical Stitch-aligned design system (`src/design-system`).
- **Implemented Web MFE Architecture**: `web-mfe/` is a separate Vite build boundary with a federated-style shell and independently deployable ES-module remotes for Patient, Doctor, Clinic Staff, and Admin. The shell loads remote URLs at runtime from `VITE_MFE_*_URL` and passes a shared BFF context; remote failures show a safe fallback instead of taking down the shell.
- **Native Compatibility**: Native iOS/Android continue consuming the shared Expo feature packages directly at build time, while Web can deploy the MFE shell and role remotes independently.

---

## 5. Planned Folder Structure

```text
Mediq-Clinic-Care/
├── .github/workflows/ci.yml
└── codebase/
    └── mediq-clinic-care/
        ├── .gitignore
        ├── .env.example
        ├── README.md
        ├── docker-compose.yml
        ├── docs/
        │   ├── API.md
        │   ├── ARCHITECTURE.md
        │   ├── DEPLOYMENT_AND_SCALING.md
        │   ├── IMPLEMENTATION_PROGRESS.md
        │   └── LEGACY_INTEGRATION.md
        ├── backend/
        │   ├── prisma/
        │   └── src/
        │       ├── config/
        │       ├── middleware/
        │       ├── modules/
        │       ├── services/
        │       ├── jobs/
        │       └── tests/
        └── frontend/
            ├── app/                   (Expo Router role & shared routes)
            └── src/
                ├── design-system/
                ├── features/
                ├── lib/
                └── tests/
```
