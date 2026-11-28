# 18. Future Enhancements

**Matching & AI**
- Learned ranker (LambdaMART) trained on outcomes; per-user preference learning from "not interested" feedback.
- Per-job tailored resume versions with diff view and one-click approve.
- Interview prep packs generated from the job description + the user's resume; mock interview voice agent.
- Salary intelligence (offer benchmarking from public pay-transparency data).

**Application coverage**
- Browser extension: assisted fill for Workday and unknown career sites inside the user's own browser, user clicks submit.
- More ATS adapters: Workable, Recruitee, Teamtailor, iCIMS, SuccessFactors (assisted where accounts are required).
- Answer library that learns: every answer the user gives is reused (with review) next time.
- Inbox sync (read-only Gmail/Outlook) to auto-detect "viewed / interview / rejected".

**Channels & partnerships** (see [17-partner-channels-white-label.md](17-partner-channels-white-label.md))
- White-label partner API, SSO (SAML/OIDC), candidate seats for agencies, outplacement firms and universities.
- Employer pilot: "only ≥ 80 % matches" inbound channel via employer-issued ATS keys; Greenhouse partner ingestion.
- Licensed job feeds (affiliate/programmatic) to broaden discovery.

**Product**
- Native mobile apps (push notifications for "needs you").
- Referrals finder (mutual connections the user imports themselves).
- Multi-language resumes & markets (EU, Middle East, SEA); localized ATS rules.
- Team/coach mode: mentors review applications before submit.

**Platform**
- Extract services along existing seams (NestJS matching service, FastAPI ML service) once team > 10 engineers.
- Multi-region active-active; tenant-level data residency.
- SOC 2 Type II, ISO 27001; EU AI Act conformity file if candidate-side tools are deemed high-risk.
