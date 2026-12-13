# MediQ — Clinic Care & Real-Time Appointment Management

MediQ is a cross-platform (**Web, Android, iOS**) clinic appointment, live queue, doctor availability, digital prescription, lab-report, and follow-up management system built around four distinct roles:

1. **Patient**
2. **Doctor**
3. **Clinic Staff** (handles front-desk check-in, rescheduling assistance, and all laboratory report operations)
4. **Admin**

---

## Repository Layout

- [`codebase/mediq-clinic-care/`](codebase/mediq-clinic-care/) — Application root (`frontend/`, `backend/`, `docs/`, `docker-compose.yml`, `.env.example`, `.gitignore`)
- [`codebase/mediq-clinic-care/backend/`](codebase/mediq-clinic-care/backend/) — Node.js + Express + TypeScript REST BFF (`/api/v1`) + Socket.IO + Prisma (PostgreSQL) + Mongoose (MongoDB)
- [`codebase/mediq-clinic-care/frontend/`](codebase/mediq-clinic-care/frontend/) — Expo + React Native + Expo Router + React Native Web (TypeScript)
- [`codebase/mediq-clinic-care/docs/`](codebase/mediq-clinic-care/docs/) — Documentation:
  - [`ARCHITECTURE.md`](codebase/mediq-clinic-care/docs/ARCHITECTURE.md)
  - [`API.md`](codebase/mediq-clinic-care/docs/API.md)
  - [`IMPLEMENTATION_PROGRESS.md`](codebase/mediq-clinic-care/docs/IMPLEMENTATION_PROGRESS.md)
  - [`DEPLOYMENT_AND_SCALING.md`](codebase/mediq-clinic-care/docs/DEPLOYMENT_AND_SCALING.md)
  - [`LEGACY_INTEGRATION.md`](codebase/mediq-clinic-care/docs/LEGACY_INTEGRATION.md)
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) — Automated CI checks for backend and frontend
- [`.github/workflows/security.yml`](.github/workflows/security.yml) — Dependency audit and CodeQL security scanning

---

## Core Workflows Implemented

1. **Appointment Booking & Atomic Queue Token Generation** — Database-enforced slot reservation (`activeSlotKey`) and sequential Queue Token issuance (`A-001`, ...).
2. **Live Queue & Waiting-Time Calculation** — Real-time queue status, patients ahead, rolling average consultation wait estimates, and server-authorized Socket.IO rooms.
3. **Doctor Availability, Emergency/Lunch Breaks & Delay Notifications** — Preserves original confirmed appointment times, recalculates revised estimates, and sends privacy-safe delay alerts only to affected patients.
4. **Digital Prescriptions & Medicine Reminders** — Finalized prescriptions, daily reminder schedules, and patient dose adherence logs (`Taken`, `Missed`, `Skipped`).
5. **Lab Report Tracking & AI-Assisted Explanations** — Clinic Staff lab workflow, validated private file uploads, authenticated downloads, de-identified OpenAI/Gemini adapter with mandatory informational disclaimer, and safe unavailable fallback when no AI key is configured.
6. **Follow-Up Appointment Booking** — Doctor follow-up recommendations with duplicate-booking protection and normal slot validation.
7. **Redis Cache & Kafka Event Streaming** — Redis-backed cache with safe fallback, transactional PostgreSQL outbox, Kafka-compatible Redpanda publishing, dependency health checks, and request correlation IDs.
8. **Security & Responsible AI Controls** — Helmet headers, API/auth/AI rate limits, strict production secret guards, role-authorized access, private report download authorization, de-identified AI prompts, timeouts, audit logging, dependency scanning, and CodeQL workflow.

---

## Quick Start

Full setup instructions are in [`codebase/mediq-clinic-care/README.md`](codebase/mediq-clinic-care/README.md):

```bash
cd codebase/mediq-clinic-care
cp .env.example .env
# Update DATABASE_URL and JWT secrets in .env

# Backend
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
npm run dev

# Frontend (in a second terminal)
cd ../frontend
npm install
npx expo start --web
```

### Synthetic Development Accounts (Dev Seed Only)
Default password (`DEMO_SEED_PASSWORD`): `MediQDemo!2026`
- **Patient**: `ananya.sharma@mediq.demo`
- **Doctor**: `priya.nair@mediq.demo`
- **Clinic Staff**: `staff@mediq.demo`
- **Admin**: `admin@mediq.demo`

> **Security Note**: Never use development seed credentials or default JWT secrets in production.
