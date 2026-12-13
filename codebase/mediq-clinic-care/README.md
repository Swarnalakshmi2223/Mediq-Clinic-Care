# MediQ — Clinic Care & Real-Time Appointment Management

\<p align="center">   \<strong>A smarter way to manage clinic appointments, patient queues, prescriptions, and laboratory reports.\</strong> \</p>

\<p align="center">   \<img src="[https://img.shields.io/badge/Platform-Web%20%7C%20Android%20%7C%20iOS-2563EB](https://img.shields.io/badge/Platform-Web%20%7C%20Android%20%7C%20iOS-2563EB)" alt="Platforms" />   \<img src="[https://img.shields.io/badge/Frontend-Expo%20%7C%20React%20Native-4630EB](https://img.shields.io/badge/Frontend-Expo%20%7C%20React%20Native-4630EB)" alt="Frontend" />   \<img src="[https://img.shields.io/badge/Backend-Node.js%20%7C%20Express-339933](https://img.shields.io/badge/Backend-Node.js%20%7C%20Express-339933)" alt="Backend" />   \<img src="[https://img.shields.io/badge/Database-PostgreSQL%20%7C%20MongoDB-4169E1](https://img.shields.io/badge/Database-PostgreSQL%20%7C%20MongoDB-4169E1)" alt="Databases" />   \<img src="[https://img.shields.io/badge/Architecture-MFE%20%7C%20BFF-0F766E](https://img.shields.io/badge/Architecture-MFE%20%7C%20BFF-0F766E)" alt="Architecture" /> \</p>

---

## Overview

**MediQ** is a cross-platform clinic management application designed to improve the experience of patients, doctors, and clinic staff through real-time appointment and healthcare workflow management.

The application brings appointment scheduling, automatic queue token generation, live waiting-time updates, doctor availability management, digital prescriptions, medicine reminders, laboratory report tracking, AI-powered report explanations, and follow-up booking into one platform.

A key feature of MediQ is its ability to communicate unexpected doctor availability changes. When a doctor takes an emergency break, lunch break, or experiences a consultation delay, the system updates the queue and estimated waiting times and notifies affected patients and clinic staff.

MediQ is built with a modular architecture, a Backend-for-Frontend (BFF), real-time communication, caching, event streaming, and polyglot persistence.

## Key Features

### 1. Appointment Booking & Automatic Token Generation

- Browse available doctors and their schedules.
- Book clinic appointments.
- Generate queue tokens automatically.
- Prevent conflicting appointment bookings.
- View appointment details and status.

### 2. Live Queue & Waiting-Time Management

- Track the current consultation queue.
- View token position and patients ahead.
- Calculate estimated waiting times.
- Receive live queue updates.
- Keep patients informed without requiring them to remain unaware in the waiting room.

### 3. Doctor Availability & Emergency Delay Notifications

- Doctors can update their availability through the application.
- Record emergency breaks, lunch breaks, unavailability, and consultation delays.
- Recalculate estimated waiting times when availability changes.
- Notify affected patients and clinic staff.
- Keep queue information consistent across the four role-based portals.

### 4. Digital Prescriptions & Medicine Reminders

- Doctors can create digital prescriptions.
- Patients can access their prescription details.
- Create medicine schedules for daily doses.
- Track medicine-taking activity.
- Receive medicine reminders and relevant notifications.

### 5. Laboratory Report Tracking & AI Explanations

- Doctors can request laboratory tests.
- Clinic staff can manage test requests and upload reports.
- Patients can view and download available reports.
- Identify laboratory values outside configured reference ranges.
- Generate AI-assisted explanations in plain language.
- Display appropriate medical safety disclaimers.

AI explanations are intended to help patients understand report terminology and values. They do not replace professional medical interpretation, diagnosis, or treatment advice.

### 6. Follow-Up Appointment Booking

- Support follow-up appointments.
- Connect follow-up visits with previous consultations.
- Allow patients to manage their upcoming appointments.

### 7. Role-Based Dashboards

MediQ supports exactly four user roles:

| Role         | Responsibilities                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Patient      | Book appointments, track tokens, view prescriptions, receive medicine reminders, access lab reports, and book follow-ups.          |
| Doctor       | Manage availability, view appointments, update consultation progress, create prescriptions, request lab tests, and review reports. |
| Clinic Staff | Manage appointments, check in patients, monitor queues, process laboratory requests, and upload reports.                           |
| Admin        | Manage users, doctors, clinic staff, departments, and overall clinic operations.                                                   |

Each role has dedicated navigation, dashboards, and permission-controlled functionality.

## Technology Stack

| Layer                     | Technologies                      |
| ------------------------- | --------------------------------- |
| Cross-platform frontend   | React Native, Expo, Expo Router   |
| Web support               | React Native Web                  |
| Web micro frontends       | React, Vite, ES module federation |
| Backend / BFF             | Node.js, Express.js, TypeScript   |
| API communication         | REST API, OpenAPI / Swagger       |
| Real-time communication   | Socket.IO                         |
| Relational database       | PostgreSQL, Prisma ORM            |
| NoSQL database            | MongoDB, Mongoose                 |
| Caching                   | Redis                             |
| Event streaming           | Redpanda / Kafka, KafkaJS         |
| Change Data Capture       | Debezium, PostgreSQL CDC          |
| AI integration            | OpenAI / Google Gemini            |
| Authentication            | JWT, role-based access control    |
| Logging                   | Pino                              |
| Monitoring                | Prometheus, Grafana               |
| Alerting                  | Alertmanager                      |
| Testing                   | Vitest                            |
| Code quality and security | ESLint, npm audit, GitHub CodeQL  |
| Infrastructure            | Docker, Docker Compose            |
| CI/CD                     | GitHub Actions                    |

## System Architecture

MediQ follows a modular architecture that separates the frontend experience, backend services, data stores, and asynchronous processing.

```mermaid
flowchart TB
    subgraph Clients["Cross-Platform Clients"]
        WEB["Web Application"]
        AND["Android Application"]
        IOS["iOS Application"]
        MFE["Vite MFE Shell + 7 Remotes"]
    end

    subgraph Backend["Backend-for-Frontend"]
        API["Express REST API"]
        AUTH["Authentication & RBAC"]
        SOCKET["Socket.IO"]
        WORKER["Background Workers"]
    end

    subgraph Data["Data & Messaging"]
        PG[("PostgreSQL")]
        MONGO[("MongoDB")]
        REDIS[("Redis Cache")]
        KAFKA[("Redpanda / Kafka")]
        CDC["Debezium CDC"]
    end

    AI["OpenAI / Gemini"]

    WEB --> API
    AND --> API
    IOS --> API
    MFE --> API
    API --> AUTH
    API --> SOCKET
    API --> PG
    API --> MONGO
    API --> REDIS
    API --> AI
    PG --> CDC
    CDC --> KAFKA
    WORKER --> KAFKA
    KAFKA --> SOCKET
    WORKER --> MONGO
```

### Architecture Highlights

- **Cross-platform frontend:** Expo and React Native Web support web, Android, and iOS from a shared frontend codebase.
- **Micro Frontends:** A Vite-based web shell integrates seven independently built remote modules.
- **Backend-for-Frontend:** Express provides a centralized REST API for authentication, authorization, business logic, and data access.
- **Real-time updates:** Socket.IO delivers queue, availability, and notification updates.
- **Caching:** Redis reduces repeated reads for frequently accessed queue and appointment-slot information.
- **Polyglot persistence:** PostgreSQL manages relational clinic data, while MongoDB stores flexible clinical documents and related records.
- **Event-driven processing:** Redpanda/Kafka and the transactional outbox support asynchronous domain events.
- **Change Data Capture:** Debezium captures PostgreSQL changes for downstream processing.
- **AI integration:** An AI provider adapter supports plain-language laboratory report explanations.

## Repository Structure

```text
Mediq-Clinic-Care/
│
├── README.md
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── security.yml
│
└── codebase/
    └── mediq-clinic-care/
        │
        ├── README.md
        ├── .env.example
        ├── .gitignore
        ├── docker-compose.yml
        │
        ├── docs/
        │   ├── API.md
        │   ├── ARCHITECTURE.md
        │   ├── DEPLOYMENT_AND_SCALING.md
        │   ├── IMPLEMENTATION_PROGRESS.md
        │   └── LEGACY_INTEGRATION.md
        │
        ├── infra/
        │   ├── cdc/
        │   └── observability/
        │
        ├── backend/
        │   ├── prisma/
        │   ├── scripts/
        │   └── src/
        │       ├── config/
        │       ├── jobs/
        │       ├── middleware/
        │       ├── models/
        │       ├── modules/
        │       ├── services/
        │       ├── tests/
        │       └── utils/
        │
        ├── frontend/
        │   ├── app/
        │   │   ├── (auth)/
        │   │   └── (app)/
        │   └── src/
        │       ├── design-system/
        │       ├── features/
        │       ├── lib/
        │       └── tests/
        │
        └── web-mfe/
            ├── scripts/
            └── src/
                ├── remotes/
                └── ...
```

## Getting Started

Follow these steps to run MediQ locally.

### Prerequisites

Install the following tools:

- Node.js 22 or later
- npm 11 or later
- Docker Desktop and Docker Compose
- Git
- PostgreSQL and MongoDB if using local database services instead of Docker

### 1. Clone the Repository

```bash
git clone https://github.com/Swarnalakshmi2223/Mediq-Clinic-Care.git
cd Mediq-Clinic-Care
```

### 2. Navigate to the Application

```bash
cd codebase/mediq-clinic-care
```

### 3. Configure Environment Variables

Create your local environment file:

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

Open `.env` and configure the required database URLs, application settings, and strong local JWT secrets.

For AI-powered laboratory explanations, configure one provider:

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key
GEMINI_API_KEY=
AI_MODEL=gpt-4o-mini
AI_REQUEST_TIMEOUT_MS=15000
```

Alternatively, select Gemini and configure its API key using the variable names and model supported by your application configuration.

Keep all API keys and secrets private. Never commit `.env` files to GitHub.

### 4. Start Infrastructure Services

Start the local database and supporting services:

```bash
docker compose up -d postgres mongodb redis
```

The Docker Compose configuration also includes the event-streaming and observability infrastructure.

Start additional services when you are ready to test those integrations:

```bash
docker compose up -d
```

Check running containers:

```bash
docker compose ps
```

### 5. Install Backend Dependencies

```bash
cd backend
npm install
```

Generate the Prisma client:

```bash
npm run prisma:generate
```

Run database migrations:

```bash
npm run prisma:migrate -- --name init
```

Seed synthetic development data:

```bash
npm run prisma:seed
```

Start the backend:

```bash
npm run dev
```

The API uses the `/api/v1` prefix. Check the configured port in your environment file.

### 6. Start the Frontend

Open another terminal:

```bash
cd codebase/mediq-clinic-care/frontend
npm install
```

Start the web application:

```bash
npx expo start --web
```

For mobile development:

```bash
npx expo start --android
```

```bash
npx expo start --ios
```

The iOS command requires a compatible macOS development environment.

### 7. Start the Web Micro Frontend

Open another terminal:

```bash
cd codebase/mediq-clinic-care/web-mfe
npm install
```

Use the package scripts to build the shell and remote modules:

```bash
npm run build
```

Refer to the web MFE package scripts and architecture documentation for the development and serving commands.

## Development Accounts

The following synthetic accounts are provided for local development through the database seed.

| Role         | Email                      |
| ------------ | -------------------------- |
| Patient      | `ananya.sharma@mediq.demo` |
| Doctor       | `priya.nair@mediq.demo`    |
| Clinic Staff | `staff@mediq.demo`         |
| Admin        | `admin@mediq.demo`         |

**Development seed password:** `MediQDemo!2026`

The password may be changed through `DEMO_SEED_PASSWORD` if supported by the seed configuration.

> **Security notice:** These credentials are for local development only. Change seed credentials and all JWT secrets before deploying outside a local development environment.

## API Documentation

MediQ exposes a versioned REST API through its Express BFF.

| Resource            | Description                                                  |
| ------------------- | ------------------------------------------------------------ |
| Authentication      | Registration, login, and user authentication                 |
| Appointments        | Appointment creation and management                          |
| Doctor Availability | Doctor schedules, breaks, and availability updates           |
| Queue               | Token generation and live queue information                  |
| Prescriptions       | Digital prescriptions and medicine schedules                 |
| Laboratory Reports  | Lab requests, report uploads, downloads, and AI explanations |
| Follow-Ups          | Follow-up appointment management                             |
| Notifications       | User notifications                                           |
| Admin               | Clinic administration and user management                    |

- **API base path:** `/api/v1`
- **Health endpoint:** `/api/v1/health`
- **API reference:** `docs/API.md`
- **OpenAPI / Swagger:** `/api/v1/docs` (when enabled by the backend configuration)

## Testing & Quality Checks

MediQ includes automated tests and quality checks for its backend and frontend.

### Backend

```bash
cd backend

npm run typecheck
npm run lint
npm test
npm run build
```

### Frontend

```bash
cd frontend

npm run typecheck
npm run lint
npm test
npm run build:web
```

### Web Micro Frontends

Run the available package scripts for type checking and building the shell and remote modules.

### Automated CI & Security

GitHub Actions workflows are included:

- `ci.yml` — automated linting, type checking, tests, and builds.
- `security.yml` — dependency auditing with `npm audit` and GitHub CodeQL security analysis.

## Security Considerations

Security is an important part of the MediQ architecture.

- JWT-based authentication.
- Role-based access control for Patient, Doctor, Clinic Staff, and Admin.
- Protected API routes and validation.
- Secure HTTP headers and CORS configuration.
- Rate limiting.
- Authorization checks for private laboratory reports.
- Environment-based secret management.
- Dependency auditing and automated code security analysis.
- AI data minimization to avoid sending direct patient identifiers for report explanations.

MediQ is a development and hackathon project. Production deployment requires additional security, privacy, clinical, infrastructure, and regulatory review.

## Deployment & Scalability

The project includes a proposed deployment and scaling architecture covering:

- Load balancing and stateless backend instances.
- Horizontal autoscaling during peak clinic hours.
- Managed Redis and event-streaming infrastructure.
- PostgreSQL replication and MongoDB replica sets.
- Secure object storage for uploaded reports.
- Multi-region availability and recovery strategies.

See [`docs/DEPLOYMENT_AND_SCALING.md`](codebase/mediq-clinic-care/docs/DEPLOYMENT_AND_SCALING.md).

## Legacy System Integration

MediQ includes a proposed integration approach for connecting with existing hospital systems, including legacy Java-based APIs.

The integration design covers:

- A dedicated integration adapter.
- Secure communication between cloud and on-premise systems.
- API and healthcare data format translation.
- Idempotency and duplicate prevention.
- Timeouts, retries, circuit breakers, and dead-letter handling.

See [`docs/LEGACY_INTEGRATION.md`](codebase/mediq-clinic-care/docs/LEGACY_INTEGRATION.md).

## Project Documentation

Detailed technical documentation is available in the `docs/` directory.

| Document                                                                              | Description                               |
| ------------------------------------------------------------------------------------- | ----------------------------------------- |
| [Architecture](codebase/mediq-clinic-care/docs/ARCHITECTURE.md)                       | System architecture and design decisions  |
| [API Documentation](codebase/mediq-clinic-care/docs/API.md)                           | Backend API details                       |
| [Implementation Progress](codebase/mediq-clinic-care/docs/IMPLEMENTATION_PROGRESS.md) | Feature implementation status             |
| [Deployment & Scaling](codebase/mediq-clinic-care/docs/DEPLOYMENT_AND_SCALING.md)     | Deployment and high-availability strategy |
| [Legacy Integration](codebase/mediq-clinic-care/docs/LEGACY_INTEGRATION.md)           | Legacy hospital integration approach      |

## Future Improvements

Potential areas for further development include:

- Advanced analytics for clinic operations.
- More comprehensive notification delivery channels.
- Enhanced appointment optimization.
- Additional healthcare system integrations.
- Production-grade monitoring, recovery, and security controls.

## Author

**Swarnalakshmi Perumal**

GitHub: [@Swarnalakshmi2223](https://github.com/Swarnalakshmi2223)

## Repository

[https://github.com/Swarnalakshmi2223/Mediq-Clinic-Care](https://github.com/Swarnalakshmi2223/Mediq-Clinic-Care)

---

\<p align="center">
&#x20; \<strong>MediQ — Your Health. Your Time. Our Care.\</strong>
\</p>

\<p align="center">
&#x20; Built to make clinic visits more transparent, connected, and patient-friendly.
\</p>
