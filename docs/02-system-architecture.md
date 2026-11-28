# 2. System Architecture

## 2.1 Context
```mermaid
flowchart LR
  U[Job seeker<br/>browser / mobile] -->|HTTPS| CDN[CloudFront + WAF]
  CDN --> WEB[Next.js web + API<br/>apps/web]
  WEB --> PG[(PostgreSQL 16<br/>+ pgvector)]
  WEB --> R[(Redis<br/>BullMQ + rate limits)]
  WEB --> S3[(S3<br/>resumes, evidence)]
  R --> W[Workers<br/>apps/worker]
  W --> PG
  W --> S3
  W --> ES[(Elasticsearch<br/>job search)]
  W -->|public APIs| ATS[Greenhouse / Lever<br/>job boards]
  W -->|WebDriver| GRID[Selenium Grid<br/>Chrome nodes]
  GRID -->|fills + submits| CAREER[Employer career sites]
  W --> LLM[Claude API]
  W --> EMB[Embeddings<br/>OpenAI or self-hosted]
  W --> SG[SendGrid]
  WEB --> AUTH[Google / Microsoft / LinkedIn OIDC]
  WEB --> STRIPE[Stripe]
```

## 2.2 Components
| Component | Tech | Responsibility | Scales on |
|---|---|---|---|
| **web** | Next.js 15 App Router, TypeScript, Tailwind, shadcn/ui, Auth.js v5 | UI, REST API routes, auth, uploads, tenant resolution | CPU (HPA) |
| **worker:ai** | Node 22, BullMQ | Resume parse (LLM + heuristic), ATS optimisation, cover letters | `resume.*` queue depth |
| **worker:ingest** | BullMQ | Pull public ATS boards, normalise, embed, close stale jobs | `jobs.ingest` depth |
| **worker:match** | BullMQ | ANN retrieval → hybrid re-score → policy → create applications | `match.user` depth |
| **worker:apply** | BullMQ + selenium-webdriver | Parallel browser submissions; employer-API submissions | `apply.browser` depth (KEDA) |
| **Selenium Grid** | Grid 4 hub + Chrome nodes | Isolated browser sessions | Pending sessions (KEDA selenium-grid scaler) |
| **worker:notify** | BullMQ | Transactional email, summaries, schedulers, GDPR erasure | singleton scheduler + queue depth |
| **embeddings** | FastAPI + sentence-transformers (optional) | Cheap self-hosted vectors | GPU/CPU pods |
| **PostgreSQL** | RDS/Aurora PG16, pgvector HNSW | System of record, vector search | Read replicas, partitioning |
| **Redis** | ElastiCache (cluster mode off for BullMQ) | Queues, rate limits, cache | Vertical + separate instances per role |
| **Elasticsearch** | OpenSearch Service | Full-text job search & facets for the search page | Shards |
| **S3** | SSE-KMS, versioning, lifecycle | Resume files, ATS versions, evidence screenshots | — |

### Why a modular monolith + workers (not microservices)
One TypeScript monorepo with shared domain packages (`packages/core`) keeps the matching/ATS/policy logic in one tested place used by both web and workers. Workers are split by **role** (env `WORKER_ROLES`) so each scales independently in Kubernetes without separate codebases. NestJS/FastAPI services can be extracted later along these same seams (see roadmap).

## 2.3 Key flows
```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant W as Web/API
  participant Q as Redis (BullMQ)
  participant AI as worker:ai
  participant M as worker:match
  participant A as worker:apply
  participant G as Selenium Grid
  participant E as Employer form
  participant N as worker:notify
  U->>W: Upload resume (PDF/DOCX)
  W->>Q: resume.parse
  Q->>AI: parse → ATS score → embed
  AI->>Q: resume.optimize, match.user
  U->>W: Save search
  W->>Q: match.user
  Q->>M: ANN top-300 → scoreMatch → decide()
  M->>Q: apply.browser (score ≥ threshold, auto-submit on)
  M->>Q: notify (ready for user) otherwise
  Q->>A: apply.browser (concurrency N)
  A->>G: new session
  G->>E: open apply URL, fill fields, upload resume
  alt form complete, no CAPTCHA/login
    G->>E: submit
    A->>Q: notify application_submitted
  else blocker
    A->>Q: notify application_needs_you
  end
  Q->>N: send email (SendGrid)
```

## 2.4 Scalability design (100k users, millions of jobs)
```mermaid
flowchart TB
  subgraph Ingest["Ingestion (hourly per board)"]
    B1[Board list<br/>Company.atsBoards] --> IQ[jobs.ingest queue]
    IQ --> IW1[ingest worker x N]
    IW1 --> EMBQ[batch embed 64/req]
  end
  subgraph Match["Matching (every ≤4h per active search)"]
    SCH[scheduler every 15 min<br/>bucketed jobIds] --> MQ[match.user queue]
    MQ --> MW[match worker x N]
    MW -->|HNSW k=300| PGV[(pgvector)]
  end
  subgraph Apply["Applying"]
    AQ[apply.browser queue] --> AW[apply worker x 1..30]
    AW --> GRID[Grid nodes x 1..60<br/>2 sessions each]
  end
  EMBQ --> PGV
  MW --> AQ
```

**Capacity math (launch target)**
- 100k users × ~30 % active × 1 match run / 4 h ≈ **7.5k match runs/h** → ~2/s; each ≈ 300-row ANN query + in-memory scoring (≈ 50 ms DB + 30 ms CPU). 6 match workers × concurrency 6 handle ~10/s.
- 50k applications/day ≈ 0.6/s average, 3/s peak. One browser session ≈ 45–90 s → **~135–270 concurrent sessions at peak** → 70–135 Chrome nodes at 2 sessions each (autoscaled; mostly idle at night).
- 5M jobs × 1536-d float4 ≈ 30 GB vectors; HNSW (m=16) fits on an r7g.2xlarge-class primary. Partition `Job` by `closedAt IS NULL` (hot) vs archive past 90 days.
- Dedupe enforced by `Application.idempotencyKey` unique index — safe under concurrent workers and retries.

**Back-pressure & fairness**: per-user concurrency (2), per-ATS-host per-minute and per-employer-board per-hour Redis budgets; jobs exceeding budget are re-delayed with jitter rather than failed.

## 2.5 Failure modes
| Failure | Behaviour |
|---|---|
| LLM outage | Heuristic parser + template rendering; optimise job retried later |
| Embedding provider outage | Hashing embedder fallback (separate `embeddingModel`, never mixed in ANN — query filters by model) |
| Selenium node crash | BullMQ retry (3×, exponential); application back to QUEUED |
| Adapter drift (selectors change) | Generic discovery fallback; failure-rate alert per ATS; auto-switch that ATS to assisted mode |
| Redis loss | AOF persistence; idempotent jobIds allow safe re-enqueue by scheduler |
