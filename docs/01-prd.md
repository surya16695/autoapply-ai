# 1. Product Requirements Document — AutoApply AI

| | |
|---|---|
| Status | v1.0 (MVP scope locked) |
| Owner | Product |
| Last updated | 2026-11-28 |

## 1.1 Problem
Job seekers spend 10–20 hours a week finding roles, tailoring resumes and re-typing the same details into application forms. Most applications are rejected by applicant tracking systems (ATS) before a human reads them, often for formatting or missing keywords rather than fit. Meanwhile employers are flooded with low-fit "spray and pray" applications from mass-apply bots.

## 1.2 Vision
**Upload one resume. Get matched to jobs that genuinely fit. Have the application done for you — honestly, within platform rules, and with a record of everything.**

AutoApply AI's position: *high-fit, compliant automation*. We apply less often than spam bots but convert better, because we only apply above a match threshold, never fabricate resume content, and respect platform terms. That makes us an employer-friendly channel too (see [17-partner-channels-white-label.md](17-partner-channels-white-label.md)).

## 1.3 Users & personas
| Persona | Need | Success looks like |
|---|---|---|
| **Active seeker** (2–10 yrs, tech/product) | Volume of *relevant* applications without the busywork | 20+ high-fit applications a week; 2+ interviews a month |
| **Passive seeker** | Be told when a great match appears | Weekly digest, 1-click apply |
| **Career switcher / new grad** | Know what to learn | Skill-gap report, ATS score improvement |
| **Agency recruiter** (white-label tenant) | Place candidates faster under own brand | Candidate seats, employer API submits |

## 1.4 Goals & non-goals
**Goals (MVP)**
1. Resume upload → parsed profile, ATS score, ATS-optimized version, missing keywords.
2. Saved searches (keywords, titles, location, work mode, salary, level) searched continuously.
3. Explainable job match score (0–100) per job; configurable apply threshold (default 80).
4. Automated application on employer career sites (Greenhouse, Lever, Ashby, SmartRecruiters) via a Selenium browser fleet; prepared "finish it yourself" applications everywhere else.
5. Email per submitted application + daily/weekly summaries.
6. Dashboard: 6 KPI widgets + application tracking table.
7. Sign-in with Google, Microsoft, LinkedIn, email/password.
8. Privacy by design: explicit consents, export, erasure, audit log.

**Non-goals (MVP)**
- Logging into or automating LinkedIn, Indeed, Glassdoor, Naukri, Wellfound, ZipRecruiter or Monster on the user's behalf (prohibited by those platforms' terms — see [research](research/platform-automation-rules-2026.md)).
- Solving CAPTCHAs or evading bot detection.
- Generating resume content the user didn't provide.
- Interview scheduling, offer negotiation (future).

## 1.5 Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| F-1 | Sign up / sign in via Google, Microsoft Entra ID, LinkedIn (OIDC) and email+password (argon2id) | P0 |
| F-2 | Consent capture at signup (Terms, Privacy, AI processing) and on enabling auto-submit; versioned, timestamped, IP/UA | P0 |
| F-3 | Profile: phone, location, links, work authorization, notice period, reusable screening answers | P0 |
| F-4 | Upload PDF/DOCX ≤5 MB; magic-byte validation; dedupe by SHA-256 | P0 |
| F-5 | Extract skills, experience, education, certifications, keywords, job titles (LLM + deterministic parser, grounded) | P0 |
| F-6 | ATS score with check-by-check breakdown and suggestions; missing keyword list vs target roles | P0 |
| F-7 | Generate ATS-optimized resume; rewritten bullets must not introduce new facts (automated guardrail) | P0 |
| F-8 | Store original, ATS and tailored resumes plus parsed profile | P0 |
| F-9 | Saved searches (≤10) + recent searches + AI suggestions; Google-like search bar with filters | P0 |
| F-10 | Continuous ingestion from public ATS job boards; re-matching every ≤4 h per active search | P0 |
| F-11 | Hybrid match score (semantic + skills + title + location + salary + experience) with hard filters and skill-gap analysis | P0 |
| F-12 | Apply policy: threshold, daily cap (≤50), per-company cap, cooldown, pause | P0 |
| F-13 | Duplicate prevention across sources (fingerprint + DB unique key) | P0 |
| F-14 | Parallel browser automation on employer forms; escalate to user on CAPTCHA/login/unknown required question | P0 |
| F-15 | Record application, timestamp, evidence screenshot, audit entry | P0 |
| F-16 | Email: per application submitted, per "needs you", daily and weekly summary | P0 |
| F-17 | Dashboard widgets: total, today, success rate, interviews, ATS score, avg match | P0 |
| F-18 | Applications table: title, company, platform, status, applied date, match, resume used; manual status updates | P0 |
| F-19 | Data export (JSON) and account erasure (30-day hard delete) | P0 |
| F-20 | Billing: Free / Pro (Stripe) | P1 |
| F-21 | White-label tenants: branding, custom domain, email sender, employer API keys | P1 |
| F-22 | AI cover letters per application | P1 |
| F-23 | Inbox parsing for status updates (Gmail/Outlook read-only OAuth) | P2 |

## 1.6 Non-functional requirements
| Area | Target |
|---|---|
| Scale | 100k users, 5M active job listings, 50k applications/day |
| Latency | p95 page TTFB < 400 ms; resume parse < 60 s; match run per user < 10 s |
| Availability | 99.9 % web/API; workers degrade gracefully (queues buffer) |
| Security | OWASP ASVS L2; encryption in transit (TLS 1.2+) and at rest (KMS); RBAC; audit log |
| Privacy | GDPR, India DPDP Act 2023 / Rules 2025, CCPA; data residency option (EU, IN) |
| Accessibility | WCAG 2.2 AA |
| Responsiveness | Mobile-first, 360 px → desktop |

## 1.7 Success metrics
- **North star:** interviews per active user per month.
- Activation: % signups with parsed resume + saved search within 24 h (target 60 %).
- Quality: interview rate per submitted application (target ≥ 5 %, ~2× industry mass-apply).
- Automation coverage: % eligible matches submitted without user action (target 55 % at MVP).
- Trust: complaint rate from employers < 0.1 % of applications; zero account bans attributable to us.

## 1.8 Risks
| Risk | Mitigation |
|---|---|
| Platform terms / account bans | No automation of job-board accounts; employer-site automation only; partner channels |
| Employer spam perception | Threshold ≥ 80 default, caps, per-company limits, no fabricated content |
| LLM hallucination in resumes | Grounding + numeric/skill diff guardrail; user review of ATS version |
| Form drift breaks adapters | Generic label-based field discovery, adapter health metrics, canary dry-runs |
| Regulatory (EU AI Act Art. 50 transparency from 2 Dec 2026; DPDP from May 2027) | AI-generated content disclosure, consent manager, DPIA |

## 1.9 Release criteria (MVP)
All P0 requirements; ≥ 90 % unit coverage on `packages/core`; security review sign-off; load test at 2× expected launch volume; DPIA completed.
