# 15–16. Implementation Roadmap & MVP Plan

## 16.1 MVP scope (what this repo implements)
| Area | In MVP | Status in repo |
|---|---|---|
| Auth: Google, Microsoft, LinkedIn, email | ✅ | `apps/web/src/auth.ts` |
| Resume upload → parse → ATS score → ATS version | ✅ | `api/resumes`, `worker jobs/resume.ts`, `core` |
| Saved searches + suggestions + recent | ✅ | `api/searches`, search page |
| Ingestion: Greenhouse + Lever public boards | ✅ | `connectors`, `jobs/ingest.ts` |
| Hybrid matching + skill gaps + policy | ✅ | `core/matcher.ts`, `core/policy.ts`, `jobs/match.ts` |
| Parallel Selenium apply (Greenhouse, Lever, Ashby, SmartRecruiters) | ✅ | `automation`, `jobs/apply.ts` |
| Needs-you / handoff flow | ✅ | application detail page |
| Emails: submitted, needs-you, daily, weekly | ✅ | `email`, `jobs/notify.ts` |
| Dashboard + applications table | ✅ | `(app)/dashboard`, `(app)/applications` |
| GDPR export / erasure, consent ledger, audit log | ✅ | `api/me`, `jobs/gdpr.ts` |
| Stripe Free/Pro | ✅ (basic) | `api/billing/*` |
| White-label tenant model + branding | ✅ (data model + theming) | `Tenant`, `lib/tenant.ts` |
| Elasticsearch search, profile editor, `/api/jobs/resolve`, stats API, per-ATS kill switch | ⏭ next | see Phase 1 |

## 15.1 Phased roadmap
```mermaid
gantt
  dateFormat  YYYY-MM-DD
  title AutoApply AI roadmap
  section Phase 0 – Foundations (wk 1–2)
  Repo, CI, infra-as-code, auth          :done, p0, 2026-12-01, 14d
  section Phase 1 – MVP (wk 3–10)
  Resume pipeline + ATS                  :p1a, 2026-12-15, 14d
  Ingestion + matching                   :p1b, after p1a, 14d
  Selenium apply + needs-you             :p1c, after p1b, 21d
  Dashboard, emails, billing             :p1d, 2027-01-05, 21d
  Security review, load test, DPIA       :p1e, after p1c, 7d
  Private beta (500 users)               :milestone, m1, 2027-02-15, 0d
  section Phase 2 – Growth (mo 3–6)
  Profile editor + answer library        :p2a, 2027-02-16, 21d
  Chrome extension (assisted Workday)    :p2b, after p2a, 30d
  Inbox status sync (Gmail/Outlook RO)   :p2c, 2027-03-15, 30d
  Learned ranker from outcomes           :p2d, 2027-04-01, 45d
  Public launch                          :milestone, m2, 2027-05-01, 0d
  section Phase 3 – Platform (mo 6–12)
  White-label partner API + SSO          :p3a, 2027-05-01, 45d
  Employer-side pilot (API submit)       :p3b, after p3a, 45d
  Partner programs (ATS/board partners)  :p3c, 2027-06-15, 90d
  SOC 2 Type II                          :p3d, 2027-05-01, 180d
```

## 15.2 Team (MVP)
2 full-stack engineers, 1 ML/backend engineer, 1 product designer (50 %), 1 PM/founder, fractional security + legal. ~10 weeks to private beta.

## 15.3 Exit criteria per phase
- **Beta**: 60 % activation, ≥ 85 % browser_submit success, < 0.1 % employer complaints, zero P0 security findings.
- **Launch**: interview rate ≥ 5 %/application, 30-day retention ≥ 35 %, unit economics positive on Pro.
- **Platform**: 3 paying white-label tenants, 1 employer API integration live.

## 15.4 Getting the MVP running
See the root [README](../README.md#quick-start).
