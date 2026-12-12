# MediQ — Legacy Clinic & Hospital System Integration Strategy

> **Scope Note:** MediQ operates independently with its own PostgreSQL + MongoDB persistence layer (`[IMPLEMENTED]`). This document defines the `[PROPOSED / TARGET]` integration adapter for connecting MediQ to an existing on-premise legacy clinic/hospital backend (e.g., Java Spring / SOAP / REST EHR or LIS).

---

## 1. Integration Architecture `[PROPOSED / TARGET]`

```mermaid
flowchart LR
  MEDIQ["MediQ BFF (/api/v1)"] -->|"Outbox Events / Sync Calls"| GW["MediQ Integration Adapter Service"]
  GW -->|"mTLS + OAuth2 Client Credentials"| APIGW["On-Premise API Gateway / VPN Tunnel"]
  APIGW --> LEGACY["Legacy Java / Hospital System\n(EHR / Billing / LIS)"]
  GW -->|"Failures after Retries"| DLQ["Dead-Letter Queue + Staff Alert"]
  GW -->|"Sanitized Trace"| AUDIT["AuditEventPayload (MongoDB)"]
```

---

## 2. Design Principles `[PROPOSED / TARGET]`

1. **Isolation via Anti-Corruption Layer (ACL)**:
   - MediQ's core booking, queue token, and delay-notification workflows **never block** waiting on slow legacy Java endpoints.
   - All outbound syncs occur asynchronously through the `OutboxEvent` / Kafka topic via a dedicated Integration Adapter that translates MediQ domain schemas into legacy DTOs (or HL7 v2 / FHIR R4 resources such as `Patient`, `Appointment`, `DiagnosticReport`, and `MedicationRequest` where the legacy system supports FHIR).
2. **Authentication & Transport Security**:
   - Site-to-site VPN or PrivateLink + mutual TLS (mTLS) + short-lived OAuth2 client-credential tokens between the Integration Adapter and the on-premise API Gateway.
3. **Validation, Mapping & Idempotency**:
   - Strict schema validation (Zod/JSON Schema) on both inbound legacy webhooks and outbound payloads.
   - Deterministic `externalCorrelationId` / `idempotencyKey` (`appointment.id`, `labRequest.requestCode`) prevents duplicate bookings or lab orders on retries.
4. **Timeouts, Circuit Breakers & Retries**:
   - Hard HTTP timeouts (e.g., 3s connect, 8s read), exponential backoff with jitter (max 5 attempts), and a circuit breaker so legacy downtime degrades cleanly to local MediQ operation without cascading failures.
   - Exhausted events move to a Dead-Letter Queue (`DEAD_LETTER` in `OutboxEvent` / Kafka DLQ) surfaced in the Admin monitoring view.
5. **Audit Trail & Data Minimization**:
   - Every cross-boundary sync records actor, correlation ID, target system, status code, and latency in `AuditEventPayload` without logging raw clinical report bodies or secrets.
