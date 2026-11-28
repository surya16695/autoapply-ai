# 4. API Design

REST over HTTPS, JSON, served by Next.js route handlers (`apps/web/src/app/api`). Every authenticated route goes through `route()` in `src/lib/server.ts`: session check → RBAC → per-user rate limit (default 120/min) → Zod validation → uniform errors.

**Conventions**
- Auth: Auth.js session cookie (JWT, `HttpOnly; Secure; SameSite=Lax`). Machine clients (white-label partners) use OAuth2 client-credentials → bearer JWT (P1).
- Errors: `{ "error": "code", "issues"?: [...] }` with 400/401/403/404/409/413/415/422/429/500.
- Idempotency: mutation endpoints accept `Idempotency-Key`; queue jobIds are deterministic.
- Pagination: `?cursor=&limit=` (max 100).
- Versioning: `/api/v1/...` for the public partner API; the first-party app uses unversioned routes.

## 4.1 Endpoints
✅ implemented in this repo · ⏭ designed, next sprint (status updates on applications are implemented as server actions).

| Method | Path | Description | Rate limit | Repo |
|---|---|---|---|---|
| GET/POST | `/api/auth/*` | Auth.js (OAuth callbacks, credentials sign-in, sign-out) | 10/15 min per IP for credentials | ✅ |
| GET | `/api/resumes` | List resumes (all versions) | default | ✅ |
| POST | `/api/resumes` | Upload (multipart `file`, `label`) → enqueues parse | 10/min | ✅ |
| GET | `/api/resumes/:id` | Parsed profile + ATS report | default | ⏭ |
| POST | `/api/resumes/:id/tailor` | Tailored version for a job (`{ jobId }`) | 20/h | ⏭ |
| DELETE | `/api/resumes/:id` | Delete a version (+ S3 object) | default | ⏭ |
| GET | `/api/searches` | Saved searches | default | ✅ |
| POST | `/api/searches` | Create saved search → enqueues match | default | ✅ |
| PATCH/DELETE | `/api/searches/:id` | Update / remove | default | ⏭ |
| GET | `/api/searches/suggest?q=` | AI suggestions + recent searches | default | ✅ |
| GET | `/api/jobs?q=&remote=&cursor=` | Matched jobs for this user, ranked | default | ✅ |
| GET | `/api/jobs/:id` | Job + match breakdown + skill gaps | default | ⏭ |
| POST | `/api/jobs/resolve` | Paste any job link → resolver result + match | 30/min | ⏭ |
| GET | `/api/applications?status=&cursor=` | Tracking table | default | ⏭ |
| GET | `/api/applications/:publicId` | Detail + timeline | default | ⏭ |
| POST | `/api/applications` | Apply now to a job (`{ jobId }`) — respects policy | 30/h | ⏭ |
| PATCH | `/api/applications/:publicId` | Update status / mark submitted | default | ✅ |
| GET/PUT | `/api/policy` | Auto-apply rules; enabling auto-submit writes an `AUTO_SUBMIT` consent | default | ✅ |
| GET/PUT | `/api/profile` | Profile + screening answers | default | ⏭ |
| GET | `/api/connections` | Platform capabilities + connection state | default | ⏭ |
| GET | `/api/stats` | Dashboard widgets | default | ⏭ |
| GET | `/api/me` | GDPR export (JSON download) | 5/min | ✅ |
| DELETE | `/api/me` | Request erasure | default | ✅ |
| POST | `/api/billing/checkout` | Stripe Checkout session | default | ✅ |
| POST | `/api/billing/webhook` | Stripe webhook (signature verified) | — | ✅ |
| GET | `/api/health` | Liveness/readiness | — | ✅ |
| — | `/api/admin/*` | Support/admin (RBAC `SUPPORT`/`ADMIN`, every call audited) | 60/min | ⏭ |

## 4.2 Examples
**Create saved search**
```http
POST /api/searches
Content-Type: application/json

{ "name": "Senior FS remote", "titles": ["Senior Full Stack Engineer"], "keywords": ["typescript","react"],
  "locations": ["Bengaluru"], "workModes": ["REMOTE","HYBRID"], "salaryMin": 3000000, "currency": "INR",
  "experienceLevels": ["SENIOR"] }
```
`201` → saved search object. Side effect: `match.user` job enqueued.

**Application detail**
```json
{
  "publicId": "AA-7K2M9Q",
  "status": "APPLIED",
  "mode": "BROWSER_SUBMIT",
  "matchScore": 87,
  "submittedAt": "2026-11-28T10:04:11Z",
  "job": { "title": "Senior Full Stack Engineer", "company": "Foo", "url": "https://job-boards.greenhouse.io/foo/jobs/123" },
  "match": { "breakdown": { "semantic": 0.68, "skills": 0.96, "title": 1, "location": 1, "salary": 1, "experience": 1 },
             "missingSkills": [], "decisionReasons": ["match 87 ≥ 80"] },
  "events": [{ "status": "APPLIED", "source": "system", "createdAt": "2026-11-28T10:04:11Z" }]
}
```

## 4.3 Partner API (white-label, P1)
`/api/v1/tenants/:tenantId/candidates`, `/candidates/:id/resumes`, `/candidates/:id/applications`, webhooks `application.submitted`, `application.status_changed` (HMAC-SHA256 signed, retried with backoff). OpenAPI spec generated from Zod schemas (`zod-to-openapi`).
