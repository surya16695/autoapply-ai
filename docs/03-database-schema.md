# 3. Database Schema

Source of truth: [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma) (PostgreSQL 16 + `pgvector`, `citext`, `pgcrypto`). Extra indexes Prisma cannot express are in [`post-migrate.sql`](../packages/db/prisma/post-migrate.sql).

## 3.1 ER diagram
```mermaid
erDiagram
  Tenant ||--o{ User : has
  Tenant ||--o{ EmployerIntegration : holds
  User ||--o| Profile : has
  User ||--o{ Account : "OAuth links"
  User ||--o{ Resume : uploads
  Resume ||--o{ Resume : "versions (ATS/tailored)"
  User ||--o{ SavedSearch : saves
  User ||--o| ApplyPolicy : configures
  User ||--o{ JobMatch : scored
  User ||--o{ Application : submits
  User ||--o{ Consent : grants
  User ||--o{ AuditLog : "actor/target"
  User ||--o{ Notification : receives
  User ||--o{ PlatformConnection : connects
  Company ||--o{ Job : posts
  Job ||--o{ JobMatch : ""
  Job ||--o{ Application : ""
  Resume ||--o{ Application : "resume used"
  Application ||--o{ ApplicationEvent : timeline

  User { string id PK; string tenantId FK; citext email; string passwordHash; enum role; enum plan; datetime deletedAt }
  Resume { string id PK; enum kind; string parentId FK; string s3Key; string sha256; json parsed; int atsScore; vector embedding }
  Job { string id PK; enum source; string externalId; string fingerprint; string title; text description; vector embedding; datetime closedAt }
  JobMatch { string id PK; int score; json breakdown; string[] missingSkills; string decision }
  Application { string id PK; string publicId UK; enum mode; enum status; int matchScore; string idempotencyKey UK; datetime submittedAt }
  Consent { string id PK; enum type; string version; bool granted; string ip }
  AuditLog { string id PK; string actor; string action; json metadata }
```

## 3.2 Table notes
| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `Tenant` | White-label brand, domain, email sender, features | `slug` UK, `customDomain` UK |
| `EmployerIntegration` | Employer-authorised ATS keys (encrypted) → `api_submit` | UK (tenant, ats, board) |
| `User` | Identity; soft-delete for erasure grace period | UK (tenantId, email) |
| `Account/Session/VerificationToken` | Auth.js adapter | tokens encrypted at app layer |
| `Profile` | Contact + screening answers (JSON keyed by normalised question) | phone encrypted |
| `Resume` | Original / ATS / tailored versions; parsed JSON; ATS report; embedding | UK (user, sha256, kind); HNSW on embedding; partial UK one default per user |
| `SavedSearch` / `RecentSearch` | Preferences that drive continuous matching | idx (isActive, lastRunAt) |
| `Company` | Normalised employer; discovered ATS boards | `normalized` UK |
| `Job` | Normalised posting from any source | UK (source, externalId); idx fingerprint; HNSW embedding; partial idx open jobs |
| `JobMatch` | Latest score + decision per (user, job) | UK (user, job); idx (user, score desc) |
| `ApplyPolicy` | Threshold, caps, auto-submit, pause | PK userId |
| `Application` | One per (user, job fingerprint) | `idempotencyKey` UK = `userId:fingerprint` (DB-level duplicate guard); `publicId` UK |
| `ApplicationEvent` | Status timeline (system, user, ATS, email parser) | idx (application, createdAt) |
| `PlatformConnection` | Per-platform connection state; **never stores third-party passwords** | UK (user, kind) |
| `Consent` | Append-only consent ledger (GDPR Art. 7 proof) | idx (user, type, createdAt desc) |
| `AuditLog` | Append-only security/audit trail; `UPDATE/DELETE` revoked from app role | idx (user, createdAt), (action, createdAt) |
| `Notification` | Email outbox with idempotent `dedupeKey` | `dedupeKey` UK |

## 3.3 Data lifecycle
- Closed jobs archived after 90 days (`Job` partitioned / moved to `job_archive`), embeddings dropped.
- Evidence screenshots: S3 lifecycle → Glacier after 30 days, deleted after 1 year.
- Erasure: `User.deletedAt` set immediately (access revoked, automation paused); hard delete + S3 purge after 30 days by `gdpr.erasure`.
- Backups: PITR 14 days; encrypted snapshots; erasure replays documented (deleted IDs log) for restores.

## 3.4 Encryption
- At rest: RDS/S3/ElastiCache encryption with KMS CMKs.
- Field-level: AES-256-GCM (`packages/db/src/crypto.ts`) for OAuth tokens, phone numbers, employer API keys, connector credentials. Data keys from KMS, versioned ciphertext (`v1.`) for rotation.
