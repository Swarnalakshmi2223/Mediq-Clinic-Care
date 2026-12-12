# MediQ — Complete Implementation Instructions for Antigravity

> **Project:** MediQ – Clinic Care & Real-Time Appointment Management  
> **GitHub repository:** https://github.com/Swarnalakshmi2223/Mediq-Clinic-Care.git  
> **Design source:** `stitch_mediqueue_clinic_management_system/` (the Google Stitch ZIP extracted into the project root)  
> **Primary instruction:** Read this entire file before changing code. Treat it as the project implementation specification and work through it in phases. Do not stop after generating a plan or static UI.

---

## 1. Project goal

Build a working, secure, responsive clinic management application named **MediQ** for Web, Android and iOS. It must support exactly four roles:

1. Patient
2. Doctor
3. Clinic Staff
4. Admin

The first complete version must implement all six core workflows:

1. Appointment booking and automatic token generation.
2. Live queue and waiting-time calculation.
3. Doctor availability, emergency/lunch breaks and appointment-delay notifications.
4. Digital prescriptions and medicine reminders.
5. Lab report tracking with AI-assisted plain-language explanations.
6. Follow-up appointment booking.

This is a real full-stack application, not a static prototype. Every important button and form must perform a real action, use backend APIs, validate input, persist data and show loading, success and error states.

Use sensible demo data only in development. Never present fake data as live production data.

## 2. First action: inspect before implementing

Before editing anything:

1. Inspect the complete existing Git repository, its branches, README, package files, source folders, environment examples, tests and current Git status.
2. Inspect every relevant file in the extracted Stitch design folder, especially:
   - `mediq_design_system.md`
   - all `code.html` files under the role and feature screen folders
   - desktop and mobile variants
   - `ui_states_edge_cases_desktop`
3. Identify the actual framework and existing implementation. Do not assume the repository is empty or overwrite working code.
4. Produce a short implementation checklist in `docs/IMPLEMENTATION_PROGRESS.md` and a technical architecture document in `docs/ARCHITECTURE.md`.
5. Tell me what is already present, what is missing, and your planned folder structure. Then proceed with implementation unless a genuine blocker requires my input.

### Important design ZIP instructions

The Stitch ZIP contains HTML screen exports and a design-system Markdown file. Treat these as the visual reference and source of truth for layout, labels, visual hierarchy, colors, spacing and responsive behavior.

- Do not assume the exported HTML is a ready-to-use React Native application.
- Do not simply embed the HTML in WebViews or make the entire app an iframe.
- Rebuild the screens as reusable components in the actual application framework.
- Reuse the Stitch assets, icons and images where licensing and technical format permit.
- Preserve MediQ branding and the design system.
- Add missing screens for doctor availability, emergency/break updates, revised appointment estimates, follow-up booking and any workflow states not present in the ZIP.
- Exactly four roles must appear throughout the app. Do not add Laboratory Staff as a fifth role. Laboratory tasks belong to Clinic Staff.

## Manual Actions and User Guidance

I am implementing this project with Antigravity, but I will perform
required external setup and configuration manually.

Whenever a manual action is needed, you MUST explain it in a
step-by-step format.

For every manual action, tell me:

1. What I need to do.
2. Why it is necessary.
3. Where I need to do it.
4. Exact steps to complete it.
5. What configuration or value is required.
6. How I can verify that it worked.
7. What I should tell Antigravity after completing it.

Examples:
- GitHub authentication.
- PostgreSQL setup.
- MongoDB setup.
- Redis and Kafka configuration.
- Expo account and mobile notification setup.
- AI API key configuration.
- Environment variable configuration.
- Testing on Android, iOS and Web.

Do not assume I have completed any manual setup.

Do not stop implementing unrelated features because one external
service is not configured.

Never ask me to paste passwords, access tokens, private keys or
secret API keys into ChatGPT or source code.

When I need to perform an action, display:

MANUAL ACTION REQUIRED

Then give me the instructions in numbered steps.

Continue implementation wherever possible while I complete
the manual action.

## 3. Preferred technology and architecture

First inspect the repository. Keep compatible, working choices already present. If the repository is empty or has no established stack, use this preferred stack:

### Frontend
- React Native with Expo.
- Expo Router for navigation.
- React Native Web for the web build.
- TypeScript preferred for maintainability; if the repository already uses JavaScript consistently, continue with JavaScript rather than performing an unnecessary rewrite.
- React Hook Form and Zod (or equivalent) for forms and validation.
- A shared API client with authentication handling.
- Socket.IO client for live updates.
- Expo Notifications for mobile push notifications, with an appropriate web notification strategy.
- Accessible components with keyboard support, readable contrast and large touch targets.

**Cross-platform requirement:** deliver Web, Android and iOS from one shared application codebase. Use platform-specific files only where genuinely needed. Verify Expo Web and mobile builds.

### Backend / BFF
- Node.js and Express.
- REST API as the Backend-for-Frontend (BFF).
- Version APIs under `/api/v1`.
- Socket.IO for real-time client updates.
- JWT access authentication and secure password hashing with bcrypt or Argon2.
- Role-based authorization enforced on the server, not only by hiding frontend controls.
- Input validation, centralized error handling, rate limiting, secure headers, CORS allowlist and audit logging.

### Persistence
Use both SQL and NoSQL meaningfully:

- PostgreSQL + Prisma: users, role profiles, doctor schedules, appointments, queue tokens, consultations, prescriptions, prescription items, lab requests, follow-up records and structured audit references.
- MongoDB + Mongoose: lab report documents/metadata where suitable, notification delivery records, medicine adherence logs and flexible event/audit payloads.

Define clear ownership for each entity. Avoid saving the same authoritative record independently in both databases. Use stable IDs and document cross-database references. Explain consistency and failure-recovery decisions in `docs/ARCHITECTURE.md`.

### Infrastructure and supporting services
- Redis: cache doctor availability, doctor schedules, appointment slot lookups and current queue snapshots. Implement invalidation when source data changes.
- Kafka: publish domain events such as `appointment.booked`, `appointment.cancelled`, `doctor.availability.changed`, `queue.updated`, `prescription.created`, `lab.report.ready` and `medicine.reminder.due`.
- MongoDB Change Streams may be used for CDC only where it adds real value. Do not claim CDC is implemented if it is not.
- Socket.IO: push authorized real-time updates to relevant role dashboards.
- Background jobs: BullMQ with Redis or a clearly documented scheduler for medicine reminders and notification retries.
- File storage: local development storage adapter and a production-ready S3-compatible adapter for lab report files. Validate file type and size; do not expose private files through public static URLs.
- AI: provider-independent service wrapper for lab report explanations. Keep API keys on the server. If no key is configured, show a clear unavailable state and allow the patient to view the original report; do not fabricate an AI summary.
- Logging: structured logs with Winston or Pino.
- Monitoring: health endpoints and metrics integration. Provide Prometheus/Grafana/Alertmanager configuration if practical; at minimum document the operational design and provide health checks.
- Quality: ESLint, formatting, unit/integration tests, npm audit and GitHub Actions. Add CodeQL workflow if compatible.

### Micro-frontend (MFE) requirement

The hackathon specification asks for MFE + BFF. Do not claim that ordinary feature folders are independently deployed micro-frontends.

Implement a practical modular frontend with clear feature boundaries and shared design-system components. Document the chosen MFE integration approach honestly. If independent runtime/deployment of MFEs is feasible with the selected Expo/Web architecture, implement and demonstrate it for the web surface. If not, provide a clearly labelled modular frontend implementation and a technically credible MFE target architecture in the documentation, explicitly distinguishing what is implemented from what is proposed. Do not break mobile builds just to imitate web-only MFE loading.



## 4. Roles, permissions and workflows

### Patient
Patient can:
- Register, sign in, sign out and manage their own profile.
- Search doctors by name, specialty, department and available date.
- View doctor profiles, clinic details and available slots.
- Book, view and request cancellation/rescheduling of appointments.
- Receive a unique queue token after a confirmed booking/check-in according to clinic rules.
- View queue position, patients ahead and estimated waiting time.
- Receive appointment reminders and delay/status notifications.
- View digital prescriptions and medicine schedules.
- Mark medicine doses as taken or missed.
- View/download their own lab reports and AI explanations.
- Request/book doctor-recommended follow-up appointments.
- View their own appointment and consultation history.

Patients must never access another patient's private records.

### Doctor
Doctor can:
- View their own dashboard, schedule and appointments.
- Set availability: Available, Busy, On Break or Unavailable.
- Schedule lunch/personal breaks and update unexpected emergency/unavailability.
- Enter a reason category and expected return time. Do not require or expose sensitive personal details.
- Resume availability.
- View their own live queue and patient details needed for care.
- Start/complete consultations.
- Create, update and sign/finalize digital prescriptions.
- Request lab tests.
- Review reports uploaded by Clinic Staff.
- Recommend follow-up and specify suggested date/window.
- See affected appointments and delay estimates after an availability change.

Doctors must not access unrelated doctors' private patient data.

### Clinic Staff
Clinic Staff can:
- Register/check in patients according to clinic policy.
- Book or manage appointments on behalf of patients with an audit trail.
- View doctor availability and clinic queues.
- Generate/manage tokens according to the queue policy.
- Mark patient arrival, no-show and queue state.
- View doctor breaks/emergencies and affected appointments.
- Communicate delay information and assist with rescheduling.
- View doctor-requested lab tests, enter results and upload lab reports.
- Update lab report status: Requested, Sample Collected, Processing, Ready, Cancelled.
- Never create or alter a doctor's prescription or clinical diagnosis.

### Admin
Admin can:
- Manage doctors, Clinic Staff, patients, departments and clinic settings.
- Manage doctor schedules and appointment configuration.
- View clinic-wide appointments, queues and availability.
- View operational reports, audit events and system status.
- Manage role assignments and deactivate accounts.
- Access only the data needed for administration. Sensitive clinical content should remain permission-controlled.

### Authorization rules
- Enforce role permissions in backend middleware and service-layer checks.
- A user can access only their own patient/doctor records unless their role and clinic assignment authorize access.
- Never trust a role, user ID or clinic ID supplied by the frontend without validating it against the authenticated user.
- Record important actions in an audit log: who performed the action, what changed, when and the relevant entity ID. Avoid logging passwords, tokens, full report contents or unnecessary sensitive data.

## 5. Detailed feature requirements

### Feature A — Appointment booking and automatic token generation

1. Patient selects department/specialty, doctor and date.
2. Backend returns real available slots based on doctor working hours, breaks, existing confirmed appointments, slot duration and clinic rules.
3. Prevent double booking using database constraints/transactions or an equivalent concurrency-safe strategy.
4. Confirm booking only after server-side validation.
5. Generate a unique token for the relevant doctor/clinic/date queue. Use a concurrency-safe sequence; do not generate tokens only in the frontend.
6. Display booking confirmation, appointment details and token.
7. Support cancellation and rescheduling with clear status history.
8. Staff-assisted booking must record the staff actor.
9. Handle no slots, duplicate requests, concurrent booking attempts and unavailable doctors gracefully.

Appointment states should be explicit, for example: `PENDING`, `CONFIRMED`, `CHECKED_IN`, `WAITING`, `IN_CONSULTATION`, `COMPLETED`, `CANCELLED`, `NO_SHOW`, `RESCHEDULE_REQUESTED`. Document the allowed transitions.

### Feature B — Live queue and waiting-time calculation

1. Display token, current queue status, patients ahead and estimated waiting time.
2. Queue must be scoped to the appropriate clinic, doctor and date.
3. Staff can check in a patient and update queue status.
4. Doctor can start and complete a consultation.
5. Update connected authorized clients through Socket.IO.
6. Recalculate estimates when consultation duration, queue membership, doctor availability or breaks change.
7. Make it clear that waiting times are estimates, not guaranteed appointment times.
8. Use a documented calculation approach, such as remaining active patients multiplied by a rolling average consultation duration, adjusted for breaks and priority rules.
9. Do not let clients arbitrarily set another patient's queue status.
10. Handle reconnecting clients by fetching the latest authoritative queue snapshot.

### Feature C — Doctor availability, emergency breaks and delay notifications

This feature is critical.

1. Doctor can set availability and schedule breaks.
2. Doctor can report an unexpected emergency or unavailability, choose a reason category (Emergency, Lunch Break, Personal Break, Other) and expected return time.
3. Backend stores an availability event and its effective interval.
4. Find affected appointments and calculate revised estimated waiting times.
5. Publish a domain event and update relevant staff, admin and patient views in real time.
6. Notify only affected patients. Do not disclose private or unnecessary details. For example: “Your doctor is temporarily unavailable. Your estimated appointment time has changed to 3:30 PM. Please check MediQ for updates.”
7. Show original appointment time and revised estimated time separately.
8. A changed estimate is not automatically a confirmed reschedule. A confirmed appointment change must follow the clinic's explicit confirmation workflow.
9. Patients can choose to continue waiting or request rescheduling where clinic policy allows.
10. Staff can assist with communication and rescheduling.
11. Doctor can update expected return time; subsequent changes must trigger another recalculation and notification.
12. On resume, recalculate the queue and update affected clients.
13. Keep an audit history of status changes and notification delivery outcomes.
14. Do not expose sensitive emergency details. Admin/staff see only the operational reason and details permitted by policy.
### Additional Doctor Emergency and Delay Requirements

The doctor availability system must work consistently across
all four roles.

When a doctor reports an emergency, lunch break or unexpected
unavailability:

1. Update the doctor's status immediately in the backend.
2. Update the Doctor Dashboard.
3. Update the Clinic Staff Dashboard.
4. Update the Admin Dashboard.
5. Identify all affected patients with upcoming appointments.
6. Recalculate estimated waiting times and affected queue positions.
7. Send notifications to affected patients.
8. Display the original appointment time and revised estimated
   time separately.
9. Display the reason category without revealing private details.
10. Record when the doctor becomes available again.

Example:

Original appointment: 2:00 PM
Doctor emergency reported: 1:30 PM
Expected return: 2:30 PM
Revised estimated consultation: 3:00 PM

Patient notification:

"Your doctor is temporarily unavailable due to an emergency.
Your estimated consultation time has changed from 2:00 PM
to 3:00 PM. We apologize for the inconvenience."

Important:

- The revised time is an estimate, not an automatic rescheduling.
- Do not send repeated notifications if the estimate has not changed.
- If the estimate changes significantly, notify affected patients.
- If the doctor extends the break, recalculate and notify again.
- When the doctor resumes, update all affected dashboards.
- Staff must be able to assist patients with rescheduling.
- Preserve the complete availability and delay history.
- If an accurate estimate is unavailable, show "Time being updated".

The same authoritative availability and delay information must
be visible across all four role dashboards, subject to permissions.

### Feature D — Digital prescriptions and medicine reminders

1. Doctor creates a prescription during/after a consultation.
2. Prescription includes medicine name, dosage, route if applicable, frequency, duration, instructions and start/end dates.
3. Validate required fields and preserve a finalized prescription version.
4. Patient can view/download their own prescription.
5. Create reminder schedules based on the prescribed timing.
6. Patient can mark doses Taken, Missed or Skipped and optionally record a note.
7. Show upcoming and past reminders.
8. Use background jobs and notification delivery records; handle retries and duplicate prevention.
9. Clearly state that reminders do not replace medical advice. Do not let AI prescribe or change dosage.
10. Use the patient's configured timezone where possible; default to clinic/user timezone consistently.

### Feature E — Lab report tracking and AI explanations

1. Doctor creates a lab test request linked to a patient and consultation.
2. Clinic Staff sees pending lab requests.
3. Clinic Staff records sample/status information and uploads a report.
4. Validate file type, size and access; store files privately.
5. Notify the patient when the report is ready.
6. Patient can view/download only their own reports.
7. Doctor can review the report linked to the patient.
8. AI explanation must be generated only from the report data/text provided to the service, with uncertainty clearly stated.
9. AI must not diagnose, prescribe, recommend treatment or imply a normal/abnormal result without adequate context and reference ranges.
10. Display this disclaimer with every AI explanation: “This is an informational explanation, not a medical diagnosis or treatment recommendation. Please discuss your results with your doctor.”
11. If parsing fails, values are missing, reference ranges are unavailable or the AI provider is not configured, explain the limitation and show the original report.
12. Do not send patient-identifying information to an external AI provider unless the integration has explicit consent, appropriate safeguards and configuration. Prefer de-identification/minimization.
13. Store AI provider/model metadata and generation timestamp; allow regeneration when appropriate.

### Feature F — Follow-up appointment booking

1. Doctor can recommend a follow-up and provide a suggested timeframe/reason.
2. Patient sees the recommendation and available slots.
3. Patient books the follow-up through the normal slot validation flow.
4. Link follow-up to the prior consultation/appointment.
5. Send reminders and show it in appointment history.
6. Prevent duplicate follow-up bookings and respect doctor availability.

## 6. Required screens

Use the Stitch design ZIP as the visual reference and implement the corresponding screens.

### Shared
- Landing/entry screen if present in design.
- Role-based login.
- Patient registration.
- Forgot/reset password.
- Notifications.
- Profile/settings.
- Loading, empty, error, offline and permission-denied states.

### Patient
- Dashboard.
- Doctor search/list.
- Doctor profile and slot booking.
- Appointment details and token confirmation.
- Live queue.
- Delay/doctor availability notification.
- Prescription list/detail.
- Medicine schedule and dose log.
- Lab report list/detail/download.
- AI report explanation.
- Follow-up booking.
- Appointment history/profile.

### Doctor
- Dashboard.
- Appointment list/calendar.
- Live queue.
- Patient details/history.
- Consultation form.
- Prescription builder.
- Lab test request.
- Lab report review.
- Follow-up recommendation.
- Availability/break/emergency update dialog and schedule.
- Affected appointment/delay overview.

### Clinic Staff
- Dashboard.
- Patient registration/check-in.
- Appointment management.
- Live queue/token management.
- Doctor availability and delay monitoring.
- Affected appointment list and rescheduling assistance.
- Lab request list.
- Lab result entry/report upload/status update.

### Admin
- Dashboard.
- Doctor management.
- Clinic Staff management.
- Patient management.
- Departments/specialties.
- Doctor schedule management.
- Appointment/queue overview.
- Availability/delay monitoring.
- Audit/activity log.
- Operational analytics/system health.

Do not create separate Laboratory Staff screens or role.

## 7. API and event design

Create a documented REST API under `/api/v1`. Use consistent response/error formats and pagination for list endpoints.

Suggested route groups (adapt to the repository's conventions):

- `/auth`
- `/users`, `/patients`, `/doctors`, `/staff`
- `/departments`
- `/doctor-schedules`, `/doctor-availability`
- `/appointments`, `/appointment-slots`
- `/queue`
- `/consultations`
- `/prescriptions`
- `/medicine-schedules`, `/medicine-logs`
- `/lab-requests`, `/lab-reports`
- `/follow-ups`
- `/notifications`
- `/admin/analytics`
- `/health`

Create OpenAPI/Swagger documentation.

Suggested domain events:
- `appointment.booked`
- `appointment.cancelled`
- `appointment.checked_in`
- `appointment.rescheduled`
- `queue.token.called`
- `queue.updated`
- `doctor.availability.changed`
- `appointment.delay.estimated`
- `prescription.created`
- `lab.request.created`
- `lab.report.uploaded`
- `lab.report.ready`
- `medicine.reminder.due`
- `notification.delivery.failed`

Use Kafka producers/consumers with retries, idempotency and dead-letter handling where feasible. Do not make the core booking transaction depend on a Kafka broker being available without a recovery strategy. Prefer a transactional outbox pattern for reliable event publication if practical. If Kafka is not runnable in the current environment, implement a clean event abstraction and document exactly what is running versus what remains to configure; do not fake Kafka functionality.

Socket.IO rooms must be authorized server-side. Examples: patient-specific room, doctor-specific room, clinic staff/admin clinic room. Never allow a client to join arbitrary rooms by supplying an ID.

## 8. Data model expectations

Design normalized, indexed models and migrations. At minimum consider:

- User, Role/RoleAssignment, PatientProfile, DoctorProfile, StaffProfile
- Clinic, Department, DoctorDepartment
- DoctorSchedule, DoctorAvailabilityEvent, BreakInterval
- Appointment, AppointmentStatusHistory, QueueToken, QueueState
- Consultation
- Prescription, PrescriptionItem
- MedicineSchedule, MedicineDoseLog
- LabRequest, LabReport
- FollowUpRecommendation
- Notification, NotificationDelivery
- AuditLog
- OutboxEvent (if using transactional outbox)

Add unique constraints and indexes for email/phone as appropriate, doctor/date/slot, queue sequence and lookup fields. Store timestamps in UTC and render in the correct timezone. Use database migrations, not manual-only schema changes.

## 9. UI and accessibility rules

Follow `mediq_design_system.md` and the Stitch screen exports.

Key design references:
- Deep Medical Blue: `#1E5FD6`
- Blue hover: `#174AAE`
- Clinical Teal accent: `#0FA3A3`
- Page background: `#F4F8FD`
- Card surface: `#FFFFFF`
- Border: `#E3E8EE`
- Main text: `#1F2937`
- Secondary text: `#5B6472`
- Success/warning/error/info colors from the design system.

Maintain:
- Clear, calm healthcare visual style.
- Minimum 16px body text where practical and 14px labels.
- Touch targets of at least 48px.
- WCAG AA contrast.
- Status chips with both icon and text; never rely on color alone.
- Desktop sidebar and responsive tablet/mobile navigation as shown in the design system.
- Friendly, plain-language messages.
- Consistent labels: “Queue Token”, “Consultation”, “Prescription” and “Lab Report”.
- All important screens should have loading, empty, error and success states.

Do not redesign the Stitch UI unnecessarily. Improve only where required for usability, accessibility, platform behavior or missing workflows.

## 10. Security, privacy and safety

- Hash passwords; never store plaintext passwords.
- Keep JWT secrets, database URLs, AI keys and storage credentials in environment variables.
- Commit only `.env.example` with placeholder values. Never commit `.env`, credentials, private keys or real patient data.
- Add `.gitignore` before creating local environment files.
- Use server-side validation and authorization on every protected endpoint.
- Add rate limiting to login, registration, password reset and AI endpoints.
- Validate uploads by MIME type, extension, file size and safe storage handling.
- Do not expose private medical files via public URLs.
- Use secure cookie/token storage appropriate to each platform.
- Minimize patient data in logs and notifications.
- Do not use real patient information in demo data, screenshots or seed scripts.
- Add consent and privacy notices for AI report explanation.
- Make clear that AI summaries are informational, not diagnosis or treatment.
- Provide account deactivation and safe data-handling paths appropriate to the demo scope.

## 11. Testing and quality gates

Write and run tests throughout development.

Minimum coverage:
- Auth and role authorization tests.
- Appointment slot availability and concurrent/double-booking tests.
- Token generation uniqueness tests.
- Queue transitions and waiting-time calculation tests.
- Doctor break/emergency delay recalculation tests.
- Correct patient/staff/doctor notification targeting tests.
- Prescription access and medicine reminder scheduling tests.
- Lab upload validation and access-control tests.
- AI unavailable/error/empty-report behavior tests.
- Follow-up booking tests.
- Frontend component and key workflow tests.

Before declaring a phase complete:
1. Run formatter/linter.
2. Run relevant tests.
3. Run typecheck if TypeScript is used.
4. Run production build.
5. Fix errors; do not hide failures or disable tests to get a green result.
6. Update `docs/IMPLEMENTATION_PROGRESS.md`.

## Complete MediQ End-to-End Acceptance Test

Before declaring the project complete, demonstrate the following
workflow using synthetic development accounts.

1. Patient registers and signs in.
2. Patient searches for a doctor.
3. Patient books an available appointment.
4. Backend generates a unique queue token.
5. Clinic Staff checks in the patient.
6. Patient sees the live queue and estimated waiting time.
7. Doctor reports an emergency or lunch break.
8. Patient receives a delay notification.
9. Clinic Staff and Admin see the same updated availability.
10. Doctor resumes availability.
11. Queue and waiting-time estimates update again.
12. Doctor starts and completes the consultation.
13. Doctor creates a digital prescription.
14. Patient views the prescription and medicine reminders.
15. Doctor requests a lab test.
16. Clinic Staff updates the lab status and uploads a report.
17. Patient receives the report-ready notification.
18. Patient views the report and AI explanation, if configured.
19. Doctor recommends a follow-up appointment.
20. Patient books the follow-up successfully.

Verify role permissions and data privacy at every step.

Test failure cases too:
- Doctor becomes unavailable during a queue.
- Appointment slot is booked by two patients simultaneously.
- Notification delivery fails.
- Patient loses internet connectivity and reconnects.
- AI service is unavailable.
- Lab report upload has an invalid file.
- Unauthorized user attempts to access another patient's report.

The application must show understandable errors and recover safely.

## 12. GitHub workflow — commit and push throughout implementation

Remote repository:
`https://github.com/Swarnalakshmi2223/Mediq-Clinic-Care.git`

Use Git carefully and push completed, tested milestones regularly rather than waiting until the end.

1. Inspect `git status`, current branch and remotes first.
2. If this codebase is already cloned from the specified repository, keep its existing remote.
3. If no remote exists, add the URL above as `origin`.
4. Do not overwrite or force-push existing remote history.
5. Create a working branch such as `feature/mediq-full-implementation` unless the repository instructions specify another branch.
6. Before each commit, inspect `git diff` and `git status`.
7. Never commit `.env`, secrets, API keys, private reports, user data, build output or `node_modules`.
8. Commit in logical milestones with clear messages, for example:
   - `chore: initialize MediQ project structure`
   - `feat: add authentication and role-based access`
   - `feat: implement appointment booking and queue tokens`
   - `feat: add live queue and doctor availability`
   - `feat: add prescriptions and medicine reminders`
   - `feat: add lab reports and AI explanations`
   - `feat: add follow-up booking`
   - `test: add workflow and authorization coverage`
   - `docs: add architecture and deployment documentation`
9. Push the branch after each meaningful, tested milestone.
10. If authentication to GitHub is required, stop and tell me exactly what manual sign-in or permission step is needed. Never ask me to paste a personal access token into chat or source code.
11. If network access or push is unavailable, continue locally, report the exact Git state and give me the commands to run. Never claim a push succeeded unless Git confirms it.

Do not push unfinished, broken code just to show frequent activity. Push small, working milestones.

### Parallel GitHub Development and Progress Tracking

I want GitHub to be updated throughout development.

After completing each meaningful and tested milestone:

1. Review the changed files.
2. Run relevant tests.
3. Check for secrets and unwanted files.
4. Review git diff and git status.
5. Commit the completed milestone.
6. Push the working branch to GitHub.
7. Confirm the push succeeded.

Do not wait until the entire application is finished.

Maintain docs/IMPLEMENTATION_PROGRESS.md with:

- Completed features.
- Features currently in development.
- Features not started.
- Tests completed.
- Build status.
- GitHub commit hash.
- Push status.
- Pending manual actions.

Never report a feature as completed when only its UI is implemented.
A feature is complete only when its UI, backend, database,
authorization, validation and relevant tests work.

## 13. Environment and local setup

Create:
- `.env.example`
- clear root README with prerequisites, install steps, environment setup, database setup, run commands, test commands and demo accounts.
- Docker Compose for local PostgreSQL, MongoDB, Redis and Kafka if compatible and practical.
- Database migration and seed commands.
- Health checks for backend and dependencies.

Use safe development seed accounts for the four roles, with clearly documented demo-only credentials. Force users to configure/change credentials before any real deployment. Do not use a universal hard-coded production password.

Provide simple commands, for example:
- install dependencies
- start infrastructure
- run migrations
- seed demo data
- start backend
- start Expo web
- start Android/iOS
- run tests
- build for production

Adapt exact commands to the final repository structure and package manager.

## Required Progress Report and Communication

At the end of every meaningful implementation session,
provide the following report:

### 1. Completed
List the actual features implemented.

### 2. Files Changed
List important files and folders created or modified.

### 3. Verification
Show the actual commands executed and their results:
- Tests
- Lint
- Typecheck
- Production build

### 4. GitHub Status
Tell me:
- Branch name.
- Commit message.
- Commit hash.
- Whether push succeeded.

### 5. Manual Actions Required
Tell me exactly what I need to do next, in numbered steps.

If no action is needed, say:
"No manual action required at this stage."

### 6. Next Step
Explain what you will implement next.

Do not give me a general progress message.
Give me specific implementation results and practical instructions.

## 14. Deployment and legacy integration documentation

The hackathon asks for deployment/scaling and legacy integration strategy. These can be documented as architecture diagrams and a clear proposal; do not claim they are deployed if they are not.

Create:
- `docs/DEPLOYMENT_AND_SCALING.md`: load balancer, stateless API instances, autoscaling, Redis, SQL/NoSQL replication and backups, object storage, Kafka, monitoring, disaster recovery and multi-region high availability.
- `docs/LEGACY_INTEGRATION.md`: secure integration with an on-premise legacy Java/API system through an integration adapter/API gateway, authentication, validation, mapping, retries, audit trail, timeouts and failure isolation. Mention HL7/FHIR only where relevant and explain the proposed scope.
- Mermaid architecture diagrams in the documentation and a slide-ready system overview.

Clearly label implemented components versus proposed/theoretical components.

## 15. Required deliverables in the repository

At completion, the repository should include:
- Working cross-platform MediQ application.
- Backend/BFF and database schema/migrations.
- Stitch-inspired responsive role screens.
- All six core workflows connected end-to-end.
- Real-time updates and notifications.
- Tests and CI workflows.
- `.env.example` and safe seed data.
- `README.md`.
- `docs/ARCHITECTURE.md`.
- `docs/IMPLEMENTATION_PROGRESS.md`.
- `docs/API.md` or OpenAPI spec.
- `docs/DEPLOYMENT_AND_SCALING.md`.
- `docs/LEGACY_INTEGRATION.md`.
- Demo instructions and known limitations.

## 16. Execution rules for Antigravity

Work in small, reviewable phases. Do not generate the entire codebase in one unverified batch.

For every phase:
1. State the goal and files/modules to be created or changed.
2. Inspect relevant existing files.
3. Implement the feature end-to-end (UI, API, persistence, authorization, validation and tests).
4. Run the app/tests/build.
5. Fix issues.
6. Update progress documentation.
7. Review the Git diff for secrets and accidental deletions.
8. Commit and push the working milestone if GitHub access is available.
9. Summarize what works, what was tested, the commit hash/branch and any manual action I need to take.

Prioritize the six end-to-end workflows before optional polish. Do not leave primary buttons as placeholders. Do not replace backend behavior with hard-coded frontend arrays. Do not fabricate AI outputs, queue updates, push delivery or Kafka processing.

If a required external service needs credentials, implement a safe provider interface and `.env.example`, continue with a local/mock development adapter that is clearly labelled, and tell me exactly how to configure the real service. Never block all other development because one optional external credential is missing.

Do not ask me to approve every small file change. Ask only when a decision is genuinely irreversible, affects existing data/history, requires paid infrastructure, requires external credentials/consent, or cannot be inferred safely from the repository.

**Start now by inspecting the repository and Stitch files, writing the progress/architecture documents, then implementing Phase 1. Continue phase by phase until all six workflows are complete and verified.**
