# MediQ REST API (`/api/v1`)

Interactive Swagger UI is served at `/api/v1/docs` (OpenAPI JSON at `/api/v1/openapi.json`).

## Endpoints Implemented Across Phases 1–6

### Health & Documentation
- `GET /api/v1/health` — System, PostgreSQL, MongoDB, Redis, Kafka/Outbox, and AI status
- `GET /api/v1/docs` & `GET /api/v1/openapi.json` — Swagger UI & OpenAPI spec

### Auth & Profile
- `POST /api/v1/auth/register` — Patient self-registration (`MQ-XXXX` MRN)
- `POST /api/v1/auth/login` — Email/phone + password + optional `expectedRole`
- `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify` — 6-digit OTP sign-in
- `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password` — Password reset
- `POST /api/v1/auth/refresh`, `GET /api/v1/auth/me`
- `PATCH /api/v1/users/me`, `POST /api/v1/users/me/deactivate`

### Doctors, Slots & Appointments (Workflow 1)
- `GET /api/v1/departments`, `GET /api/v1/doctors`, `GET /api/v1/doctors/:doctorId`
- `GET /api/v1/appointment-slots?doctorId=...&date=YYYY-MM-DD`
- `POST /api/v1/appointments`, `GET /api/v1/appointments`, `GET /api/v1/appointments/:id`
- `POST /api/v1/appointments/:id/cancel`, `POST /api/v1/appointments/:id/reschedule`

### Live Queue & Doctor Availability / Delays (Workflows 2 & 3)
- `GET /api/v1/queue/doctor/:doctorId`
- `POST /api/v1/queue/:appointmentId/check-in`, `POST /api/v1/queue/:appointmentId/no-show`
- `POST /api/v1/queue/:appointmentId/call`, `POST /api/v1/queue/:appointmentId/complete`
- `GET /api/v1/doctor-availability`
- `POST /api/v1/doctor-availability/me`, `POST /api/v1/doctor-availability/me/resume`
- `POST /api/v1/doctor-availability/appointments/:appointmentId/delay-choice`

### Prescriptions & Medicine Reminders (Workflow 4)
- `POST /api/v1/prescriptions`, `GET /api/v1/prescriptions`, `GET /api/v1/prescriptions/:id`
- `GET /api/v1/medicine-schedules`, `POST /api/v1/medicine-logs`

### Lab Requests & AI Report Explanations (Workflow 5)
- `POST /api/v1/lab-requests`, `GET /api/v1/lab-requests`, `PATCH /api/v1/lab-requests/:id/status`
- `POST /api/v1/lab-reports/:labRequestId/upload` (Clinic Staff only)
- `GET /api/v1/lab-reports/:labRequestId`, `GET /api/v1/lab-reports/:labRequestId/download`
- `POST /api/v1/lab-reports/:labRequestId/ai-summary`

### Follow-Ups, Notifications, Staff & Admin (Workflow 6)
- `POST /api/v1/follow-ups`, `GET /api/v1/follow-ups`, `POST /api/v1/follow-ups/:id/book`
- `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`, `POST /api/v1/notifications/read-all`
- `GET /api/v1/staff/patients`, `POST /api/v1/staff/patients`
- `GET /api/v1/admin/overview`, `GET /api/v1/admin/users`, `POST /api/v1/admin/doctors`, `POST /api/v1/admin/staff`, `PATCH /api/v1/admin/users/:id/status`, `POST /api/v1/admin/departments`, `GET /api/v1/admin/audit-logs`
