# 11. Auto Application Engine Design

Code: `packages/automation` (resolver, field mapper, Selenium adapters), `apps/worker/src/jobs/apply.ts`, `packages/core/src/policy.ts`.

## 11.1 Principle: redirect every job to the employer's own application
Job boards are discovery surfaces; the application itself almost always lives on the employer's ATS. The engine resolves each job link to that target and automates **there**, where a public application form is intended to receive candidate submissions.

| Target | Detection | Mode | Unattended? |
|---|---|---|---|
| Greenhouse (`boards.`/`job-boards.greenhouse.io`, `?gh_jid=`) | URL | `browser_submit` (or `api_submit` with employer key) | Yes, with consent |
| Lever (`jobs.lever.co/{site}/{id}` → `/apply`) | URL | `browser_submit` (or `api_submit`) | Yes |
| Ashby (`jobs.ashbyhq.com/{org}/{id}` → `/application`) | URL | `browser_submit` | Yes |
| SmartRecruiters | URL | `browser_submit` | Yes |
| Workday (`*.myworkdayjobs.com`) | URL | `assisted` — candidate account per employer | No — user logs in & submits |
| Unknown career site | fallback | `assisted` | No |
| LinkedIn, Indeed, Glassdoor, ZipRecruiter, Monster, Naukri, Wellfound | host | `handoff`, unless the listing carries an external "apply on company site" URL that resolves to an ATS above | No |

Why job-board accounts are not automated: their terms explicitly prohibit it (LinkedIn User Agreement §8.2; Indeed terms §A.3.5, Sept 2026; Naukri, Wellfound, ZipRecruiter, Monster similar), bans hit the user, Indeed/Glassdoor accounts are now linked, and it would require storing users' passwords. See [research](research/platform-automation-rules-2026.md).

## 11.2 Architecture
```mermaid
flowchart LR
  M[match worker] -->|apply.browser jobId=apply:appId| Q[(BullMQ)]
  Q --> W1[apply worker 1<br/>concurrency 4]
  Q --> W2[apply worker 2..N]
  W1 --> RL{Redis budgets<br/>per ATS host/min<br/>per employer board/h<br/>per user concurrent}
  RL -->|over budget| D[re-delay 1–3 min + jitter]
  RL -->|ok| G[Selenium Grid hub]
  G --> N1[Chrome node] & N2[Chrome node] & N3[...]
  N1 --> F[Employer form]
  W1 --> S3[(evidence screenshot)]
  W1 --> DB[(Application + events + audit)]
  W1 --> E[notify queue]
```
Parallelism = worker replicas × `BROWSER_CONCURRENCY`, capped by Grid slots. Both autoscale with KEDA (queue length → workers; pending sessions → Chrome nodes).

## 11.3 Per-application state machine
```mermaid
stateDiagram-v2
  [*] --> QUEUED: decide()=submit
  [*] --> READY: decide()=review (assisted/handoff/cap)
  QUEUED --> SUBMITTING: worker picks up
  SUBMITTING --> APPLIED: confirmation detected
  SUBMITTING --> NEEDS_USER: captcha / login wall / unknown required question
  SUBMITTING --> QUEUED: transient failure (retry ≤3)
  QUEUED --> FAILED: retries exhausted
  READY --> APPLIED: user "I submitted it"
  NEEDS_USER --> APPLIED: user finishes
  APPLIED --> VIEWED --> IN_REVIEW --> INTERVIEW --> OFFER
  APPLIED --> REJECTED
  IN_REVIEW --> REJECTED
  INTERVIEW --> REJECTED
```

## 11.4 Form filling (`BaseAtsAdapter.apply`)
Adapters run against a small `BrowserPort` interface (`packages/automation/src/form-runner.ts`): `SeleniumPort` in production on the Grid, `PlaywrightPort` in the end-to-end tests — so the tests drive the exact production adapter code in a real Chrome.

1. Open apply URL in a fresh, isolated session (no shared cookies between users).
2. Adapter hook (e.g. click "Apply").
3. Wait for form; **check blockers** (reCAPTCHA/hCaptcha/Turnstile iframes, password fields).
4. Discover fields generically (label `for`, wrapping label, `aria-label`, legend, placeholder; options for selects/radios; required flags).
5. `planForm()` resolves every field from the profile:
   - standard fields (name, email, phone, links, location, current company/title, years, notice, salary, authorization, sponsorship);
   - saved screening answers (exact, then fuzzy ≥ 0.6 token overlap);
   - EEO/demographic: saved answer only with `SENSITIVE_ANSWERS` consent, else "Decline to self-identify";
   - employer consent checkboxes: never ticked automatically if required → escalate;
   - **any required field we can't answer → stop before submitting** (`NEEDS_USER`). We never guess.
6. Fill (upload resume via Grid file detector), re-check blockers, click submit.
7. Wait for confirmation pattern or a blocker; capture screenshot + confirmation text as evidence.
8. Record outcome, audit log, email.

`DRY_RUN_APPLY=true` fills but never submits — used for adapter canaries in CI/staging against real forms on a daily schedule.

## 11.5 Safeguards
- Threshold (default 80), daily cap (≤ 50 hard max), ≤ 3 per company / 30 days, cooldown.
- Auto-submit requires the user's explicit, logged `AUTO_SUBMIT` consent; off by default.
- No CAPTCHA solving, no stealth plugins, no fingerprint spoofing, honest automation.
- Only the user's real data; no fabricated answers; cover letters only reference resume facts.
- Kill switches: per-user pause (implemented); per-ATS disable flag auto-tripped when failure rate > 20 % / 1 h and a global pause (next sprint).
- Every submission evidenced (screenshot in S3) and audited.

## 11.6 Employer-API mode
When a tenant holds an employer-authorised key (`EmployerIntegration`), `effectiveMode()` upgrades Greenhouse/Lever jobs for that board to `api_submit` → `connector.submit()` posts server-side (Greenhouse Basic auth, Lever `?key=`), no browser involved. Fallback to browser on missing key.

## 11.7 Adapter maintenance
Selectors drift. Mitigations: generic discovery first, adapter-specific overrides minimal; synthetic dry-run canaries per ATS daily; success-rate dashboards per ATS/adapter version; screenshots on failure for quick fixes.
