# MediQ — Deployment & Scaling Architecture

> **Important Honesty & Scope Note:**  
> This document describes both the **currently implemented local/containerized setup** (`[IMPLEMENTED]`) and the **proposed production deployment & scaling architecture** (`[PROPOSED / TARGET]`) for MediQ. Do not treat `[PROPOSED / TARGET]` sections as live cloud infrastructure unless explicitly provisioned.

---

## 1. Current Local & Containerized Setup `[IMPLEMENTED]`

- **Local Development / Docker Compose** (`codebase/mediq-clinic-care/docker-compose.yml`):
  - Backend BFF (`Express` + `Socket.IO`) on Node.js (`:4000`)
  - Frontend (`Expo` + `React Native Web`) serving Web, Android, and iOS from one shared codebase
  - `PostgreSQL 17` (host `:5433`, container `:5432`) for authoritative clinical/appointment/queue relational state
  - `MongoDB 8` (host `:27018`, container `:27017`) for lab report documents, notification delivery records, medicine adherence logs, and audit payloads
  - `Redis 7` (`:6379`) optional in dev; cache helpers fall back safely when Redis is disabled or unavailable while PostgreSQL remains the source of truth
  - `Redpanda / Kafka` (`:9092`) starts with the normal Compose service set and receives transactional `OutboxEvent` events from PostgreSQL
  - `Debezium Connect` (`:8083`) reads PostgreSQL logical replication and publishes selected table changes to `mediq.cdc.public.*` topics; `cdc-init` registers the connector automatically
  - `Prometheus` (`:9090`), `Alertmanager` (`:9093`), and `Grafana` (`:3001`) scrape the BFF `/metrics` endpoint and evaluate operational alerts

---

## 2. Target Production Architecture `[PROPOSED / TARGET]`

```mermaid
flowchart TB
  DNS["CDN / WAF / TLS Edge"] --> LB["Application Load Balancer (Sticky WS / L7)"]

  subgraph Compute["Stateless Compute Tier (Autoscaling)"]
    BFF1["MediQ BFF Instance 1"]
    BFF2["MediQ BFF Instance 2"]
    WORKER["BullMQ Reminder & Outbox Workers"]
    MFE_CDN["Static Web & MFE Bundle Origin"]
  end

  subgraph RealTime["Real-Time & Caching"]
    REDIS[("Managed Redis Cluster\n(Socket.IO Adapter + Slot/Queue Cache + BullMQ)")]
    KAFKA["Managed Kafka\n(Domain Events + DLQ)"]
  end

  subgraph Data["Managed Persistence"]
    PG_P[("PostgreSQL Primary")]
    PG_R[("PostgreSQL Read Replica")]
    MG[("MongoDB Atlas / Replica Set")]
    S3[("Private S3 / Object Storage\n(Encrypted Lab Reports)")]
  end

  subgraph Obs["Observability"]
    PROM["Prometheus + Alertmanager"]
    GRAF["Grafana Dashboards"]
  end

  DNS --> MFE_CDN
  LB --> BFF1 & BFF2
  BFF1 & BFF2 <--> REDIS
  BFF1 & BFF2 --> PG_P
  BFF1 & BFF2 --> PG_R
  BFF1 & BFF2 --> MG
  BFF1 & BFF2 --> S3
  WORKER --> PG_P & MG & REDIS & KAFKA
  PROM --> BFF1 & BFF2 & WORKER
  PROM --> GRAF
```

### Key Production Design Decisions `[PROPOSED / TARGET]`
1. **Stateless BFF & Horizontal Scaling**: All REST endpoints authenticate via stateless JWTs. Socket.IO scales horizontally using the `@socket.io/redis-adapter` backed by Redis Pub/Sub so a patient connected to Instance 1 receives doctor delay events triggered on Instance 2.
2. **SQL & NoSQL Replication and Backups**: PostgreSQL runs Primary + Read Replica with automated daily snapshots and WAL archiving; MongoDB runs a 3-node Replica Set with encrypted volumes.
3. **Private Object Storage**: Lab report files are stored in a private S3-compatible bucket with server-side encryption and served strictly via backend-authorized streams/presigned URLs.
4. **Monitoring & Alerting**: `/api/v1/health` exposes PostgreSQL, MongoDB, Redis, Kafka/Outbox, and AI provider status for Prometheus/Grafana/Alertmanager probes. The BFF also exposes authenticated `/metrics` in production with request latency, status, dependency, and CDC consumer metrics.
5. **Disaster Recovery & Multi-Region HA**: Active-passive multi-region failover with async cross-region replication and graceful offline degradation on mobile clients.
