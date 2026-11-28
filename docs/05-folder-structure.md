# 5. Folder Structure

pnpm workspaces + Turborepo monorepo.

```text
autoapply-ai/
├── apps/
│   ├── web/                         # Next.js 15 (App Router) — UI + REST API
│   │   ├── src/app/
│   │   │   ├── page.tsx             # Landing
│   │   │   ├── login/               # Login / signup (+ server actions)
│   │   │   ├── (app)/               # Authenticated shell (sidebar + mobile bottom nav)
│   │   │   │   ├── dashboard/
│   │   │   │   ├── search/
│   │   │   │   ├── applications/[id]/
│   │   │   │   ├── resumes/
│   │   │   │   ├── settings/
│   │   │   │   └── billing/
│   │   │   └── api/                 # Route handlers (resumes, searches, jobs, policy, me, billing, health, auth)
│   │   ├── src/components/ui/       # shadcn/ui-compatible primitives
│   │   ├── src/lib/                 # server helpers (route wrapper, rate limit, tenant, status)
│   │   ├── src/auth.ts              # Auth.js v5 config
│   │   └── src/middleware.ts        # Route protection
│   └── worker/                      # BullMQ workers (roles: ai, ingest, match, apply, notify)
│       └── src/
│           ├── main.ts              # Role → queues, schedulers
│           ├── queues.ts  env.ts  llm.ts  embedder.ts  storage.ts  audit.ts
│           └── jobs/                # resume, ingest, match, apply, notify, gdpr
├── packages/
│   ├── core/                        # Pure domain logic (no I/O) — fully unit-tested
│   │   └── src/ resume-parser · skills · ats · embeddings · matcher · policy · text · types
│   ├── automation/                  # Redirect resolver, field mapper, Selenium adapters
│   │   └── src/ resolver · field-mapper · discover · form-runner (BrowserPort) · adapters · selenium/{driver,port}
│   ├── connectors/                  # Job-source connectors (Greenhouse, Lever, handoff boards)
│   ├── db/                          # Prisma schema, client, pgvector helpers, field crypto, seed
│   └── email/                       # Templates + SendGrid sender
├── services/
│   └── embeddings/                  # Optional FastAPI sentence-transformers sidecar
├── infra/
│   ├── docker/                      # docker-compose (PG, Redis, ES, MinIO, Mailpit, Selenium Grid), Dockerfiles
│   └── k8s/base/                    # Deployments, HPA, KEDA ScaledObjects, Ingress, NetworkPolicies
├── tests/                           # Cross-package pipeline test
├── docs/                            # This design set + research
└── .github/workflows/ci.yml         # Tests, typecheck, gitleaks, trivy
```

**Dependency rule**: `core` depends on nothing; `connectors` and `automation` depend on `core`; `db` is I/O; apps compose packages. Business rules live in `core` so web and workers can't drift.
