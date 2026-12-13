# MediQ — Clinic Care & Real-Time Appointment Management

Cross-platform Clinic Queue, Appointment, Digital Prescription, Lab Report, and Follow-Up application built under `codebase/mediq-clinic-care/`.

## Directory Structure

- `backend/` — Node.js + Express + TypeScript REST BFF (`/api/v1`) + Socket.IO + Prisma (PostgreSQL) + Mongoose (MongoDB)
- `frontend/` — Expo + React Native + Expo Router + React Native Web (Web, Android, iOS)
- `docs/` — Architecture, API, Implementation Progress, Deployment & Scaling, and Legacy Integration docs
- `.gitignore` — Ignores `.env`, `node_modules/`, build outputs, and private storage
- `docker-compose.yml` — Local containers for PostgreSQL 17, MongoDB 8, Redis 7, and Redpanda (Kafka)
- `.env.example` — Environment template with Docker host ports PostgreSQL 5433 and MongoDB 27018

## Prerequisites

- Node.js 22+ (tested on Node v24.16.0) & npm 11+
- PostgreSQL 17 (local service or Docker; Docker uses host port 5433)
- MongoDB 8 (local service or Docker)
- Optional: Redis 7, Kafka/Redpanda, OpenAI or Gemini API key

## Quick Start

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
# Docker PostgreSQL is available at localhost:5433; MongoDB at localhost:27018.
# Edit .env with strong local JWT secrets before exposing the service.
```

### 2. Start Databases (or use your local services)
```powershell
docker compose up -d postgres mongodb redis
```

### 3. Backend Setup, Migration & Demo Seed
```powershell
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
npm run dev
```

### 4. Frontend Setup (Web / Android / iOS)
```bash
cd frontend
npm install
npx expo start --web
# Or: npx expo start --android / --ios
```

## Synthetic Development Accounts (Dev Seed Only)
Default seed password (configurable via `DEMO_SEED_PASSWORD`): `MediQDemo!2026`
- **Patient:** `ananya.sharma@mediq.demo`
- **Doctor:** `priya.nair@mediq.demo`
- **Clinic Staff:** `staff@mediq.demo`
- **Admin:** `admin@mediq.demo`

> **Security Warning:** Change all JWT secrets and seed credentials before any non-local deployment.

## Verification Commands
```bash
# Backend
cd backend && npm run typecheck && npm run lint && npm test && npm run build

# Frontend
cd frontend && npm run typecheck && npm run lint && npm test && npm run build:web
```
