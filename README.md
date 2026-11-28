# AutoApply AI

Upload one resume and AutoApply AI applies to the jobs it fits: it parses and ATS-optimizes the resume, matches it against jobs, then fills and submits employer applications in parallel with Selenium. Every application is emailed to the user and tracked on a dashboard.

> **How applying works.** Every job is sent to the **employer's own application page** (Greenhouse, Lever, Ashby, SmartRecruiters), where a Selenium Grid fills and submits the form.
>
> Some jobs come back to the user instead:
> - **Job-board-only listings** (LinkedIn, Indeed, Glassdoor, Naukri, Wellfound, ZipRecruiter, Monster): these platforms ban third-party automation in their terms, so the user gets a prepared application to submit themselves.
> - **Workday forms**: these need the candidate's own account with each employer.
> - **Blocked forms**: if a form shows a CAPTCHA or asks a required question the profile can't answer, the worker stops and the user finishes it.
>
> See [docs/research](docs/research/platform-automation-rules-2026.md) and [partner channels](docs/17-partner-channels-white-label.md) for the white-label and employer-API routes.

## What's inside
| Path | What |
|---|---|
| `apps/web` | Next.js 15 + TypeScript + Tailwind + shadcn/ui: landing, login (Google, Microsoft, LinkedIn, email), dashboard, job search, applications, resumes, settings, billing, REST API |
| `apps/worker` | BullMQ workers: resume parse/optimise (Claude), job ingestion, matching, **parallel Selenium apply**, employer-API apply, emails, summaries, GDPR erasure |
| `packages/core` | Resume parser, skill taxonomy, ATS scorer, embeddings, hybrid matcher, apply policy (pure TS, tested) |
| `packages/automation` | Redirect resolver (any job link → employer ATS), form field mapper, Selenium adapters |
| `packages/connectors` | Greenhouse / Lever public job-board APIs, plus handoff descriptors for the job boards |
| `packages/db` | Prisma schema (PostgreSQL + pgvector), field encryption, seed |
| `packages/email` | Email templates (submitted, needs-you, daily, weekly) and the SendGrid sender |
| `infra` | docker-compose (Postgres, Redis, MinIO, Mailpit, **Selenium Grid**), Dockerfiles, Kubernetes + KEDA autoscaling |
| `docs` | All 18 design deliverables (PRD, architecture, schema, API, wireframes, flows, security, deployment, roadmap, costs) |

## Quick start
Requirements: Node ≥ 22.18, pnpm 9, Docker.

```bash
pnpm install
cp .env.example .env            # fill AUTH_SECRET, FIELD_ENCRYPTION_KEY (openssl rand -base64 32), OAuth + API keys
pnpm infra:up                   # Postgres+pgvector, Redis, MinIO, Mailpit, Selenium hub + Chrome
docker compose -f infra/docker/docker-compose.yml up -d --scale chrome=4   # more parallel browsers
pnpm db:generate && pnpm db:migrate
pnpm --filter @autoapply/db run post-migrate   # HNSW vector indexes
pnpm db:seed                    # default tenant + starter employer boards
DRY_RUN_APPLY=true pnpm dev     # web on :3000 + workers; forms are filled but never submitted
```
Set `DRY_RUN_APPLY=false` to submit for real. The user must also turn on **Settings → Submit automatically**; that consent is logged.

Watch the browsers at http://localhost:4444 (Selenium Grid UI). Emails are caught at http://localhost:8025 (Mailpit).

## Tests
```bash
pnpm test        # unit: core, connectors, automation, email + cross-package pipeline test (tests/)
pnpm test:e2e    # real headless Chrome: production adapters fill & submit mock Greenhouse/Lever forms
```
| Suite | What it proves |
|---|---|
| `packages/core` (7) | resume parsing, skills, ATS score, matching, policy (threshold, caps, dedupe, consent) |
| `packages/connectors` (4) | Greenhouse/Lever listing normalisation, employer-key submit, handoff-only boards |
| `packages/automation` (5 + 9 e2e) | redirect resolver, field mapper; **in Chrome**: Greenhouse & Lever submit with correct values + resume upload, CAPTCHA / login wall / unknown question / consent box stop before submitting, hidden CAPTCHA ignored, dry run never submits |
| `packages/email` (3) | required fields present, HTML escaped, summaries |
| `tests/pipeline` (1) | resume → listings → match → decide → redirect → form plan → email, incl. cross-post dedupe and daily cap |

Unit tests run with no install (`node --test …`, Node ≥ 22.18). The e2e suite needs Playwright + Chrome (CI installs them) and skips itself otherwise.

## Apply pipeline
```
resume.parse → resume.optimize → match.user ──► apply.browser (Selenium Grid, N parallel) ──► notify.email
                                   │            apply.api (employer-authorised ATS key)
                                   └──────────► READY / NEEDS_USER → user finishes → tracked
```
Safeguards:
- **Before applying:** a match threshold (default 80), a daily cap (at most 50) and a per-company cap.
- **Duplicates:** blocked by a job fingerprint and a unique database key.
- **Consent:** auto-submit happens only after the user opts in, and that consent is logged.
- **Pacing:** request budgets per ATS host and per employer board.
- **Records:** an evidence screenshot and an audit-log entry for every submission.

## Not built yet (see docs/14-roadmap-mvp.md)
- Profile editor UI (phone, work authorization, saved screening answers). This is what raises the share of applications that submit with no user step.
- `/api/jobs/resolve` (paste any job link), Elasticsearch-backed search, and the per-ATS automatic kill switch.
- The white-label partner API, admin console and SSO.

## License
Proprietary. All rights reserved.
