# 13. Security Architecture

Target: OWASP ASVS Level 2, SOC 2 Type II within 12 months of launch, GDPR / India DPDP / CCPA compliant.

## 13.1 Layers
```mermaid
flowchart TB
  subgraph Edge
    CF[CloudFront + AWS WAF<br/>managed rules, bot control, geo/rate rules]
  end
  subgraph App["Application (EKS private subnets)"]
    WEB[web: Auth.js JWT, RBAC, Zod validation,<br/>rate limits, CSP/HSTS headers]
    WK[workers: least-privilege IRSA roles]
    GRID[Selenium nodes: isolated namespace,<br/>egress-only, no secrets mounted]
  end
  subgraph Data
    PG[(RDS PG: KMS, TLS, IAM auth)]
    RS[(ElastiCache: TLS + AUTH)]
    S3[(S3: SSE-KMS, block public, versioning)]
    SM[Secrets Manager]
  end
  CF --> WEB
  WEB --> PG & RS & S3
  WK --> PG & RS & S3 & SM
  WK --> GRID
```

## 13.2 Controls
| Requirement | Implementation |
|---|---|
| OAuth 2.0 / OIDC | Auth.js providers: Google, Microsoft Entra ID, LinkedIn (identity scopes `openid profile email` only) |
| JWT | Auth.js JWT sessions signed with `AUTH_SECRET` (rotated), 7-day max age, `HttpOnly; Secure; SameSite=Lax`; partner API: short-lived (15 min) client-credentials JWTs |
| Passwords | argon2id (19 MiB, t=2), min 12 chars, breached-password check (HIBP k-anonymity, P1), lockout via rate limits |
| Encryption in transit | TLS 1.2+ (ALB policy TLS13-1-2-2021-06), HSTS preload, TLS to RDS/Redis |
| Encryption at rest | KMS CMKs for RDS, S3, ElastiCache, EBS; AES-256-GCM field encryption for tokens, phone, employer keys (`packages/db/src/crypto.ts`) |
| Rate limiting | WAF (IP), Redis fixed windows per IP/user/route (`src/lib/rate-limit.ts`), login 5/15 min per email, signup 5/h per IP |
| RBAC | Roles USER / SUPPORT / ADMIN in JWT; `route({ roles })` guard; every query scoped by `userId` (and `tenantId`) — no IDOR; support access to user data requires a ticket id and is audited |
| Audit logs | Append-only `AuditLog` (DB role cannot UPDATE/DELETE): sign-ins, uploads, policy/consent changes, every application decision and submission, exports, erasure, admin actions; shipped to S3 Object Lock (WORM) for 1 year |
| Input validation | Zod on all bodies; upload magic-byte checks, 5 MB cap; malware scan (ClamAV Lambda on S3 put, P1) |
| Output safety | React escaping; CSP; email templates HTML-escape all user/job text |
| LLM safety | Resume/job text wrapped as untrusted data, tool-use structured output, schema validation, grounding checks, no tool access for the model |
| Secrets | AWS Secrets Manager → External Secrets Operator; never in images or repo (gitleaks in CI) |
| Supply chain | Lockfile, Dependabot, Trivy FS/image scans, SBOM (Syft), signed images (cosign), non-root distroless-style containers |
| Network | Private subnets, default-deny NetworkPolicies, egress allow-list for workers (ATS hosts, LLM, SendGrid); Selenium nodes in their own namespace |

## 13.3 Abuse prevention
| Threat | Control |
|---|---|
| Spam applications | Match threshold, daily cap ≤ 50, per-company ≤ 3/30 days, no fabricated content, per-ATS-host and per-board budgets |
| Duplicate submissions | Fingerprint + `Application.idempotencyKey` UNIQUE + deterministic queue jobIds |
| Unauthorized account access | OAuth/OIDC, argon2id, rate limits, session revocation on erasure, new-device sign-in email (P1), optional TOTP/passkeys (P1) |
| Unauthorized applications | Auto-submit requires logged `AUTO_SUBMIT` consent; email for every submission with link; one-click pause |
| Credential exposure | We do not store third-party job-board passwords at all; employer API keys encrypted, scoped per tenant |
| Fake/multi accounts | Email verification, disposable-domain block, device + payment fingerprint for trial abuse |

## 13.4 Privacy & compliance
- **Lawful basis**: contract (core service) + explicit consent for AI processing, auto-submit and sensitive (EEO) answers; consent ledger with policy version, timestamp, IP, UA.
- **Data subject rights**: export (`GET /api/me`), erasure (`DELETE /api/me`, 30-day hard delete), rectification (profile edit), objection (pause/opt-out).
- **Data minimisation**: no demographic data unless user opts in; evidence screenshots expire after 1 year.
- **EU AI Act**: Art. 50 transparency (applies to existing systems from 2 Dec 2026) — AI-generated cover letters/answers disclosed to the user and labelled in the product; high-risk (Annex III 4(a)) obligations now from 2 Dec 2027 — DPIA + risk management prepared in case candidate-side tools are in scope.
- **India DPDP**: consent notices (Rule 3) and breach notification ready before 13 May 2027; consent-manager integration option.
- **Residency**: EU and IN deployments (separate RDS/S3) selectable per tenant.
- **Sub-processors**: Anthropic, OpenAI, SendGrid, Stripe, AWS — DPAs, listed publicly.
- **Incident response**: runbooks, 72 h regulator notification path, user notification templates.
