# 12. Email Notification Design

Code: `packages/email` (templates, SendGrid sender), `apps/worker/src/jobs/notify.ts`.

## 12.1 Messages
| Template | Trigger | Subject | Content |
|---|---|---|---|
| `application_submitted` | Application → APPLIED (browser or API) | `Application submitted: {title} at {company}` | Job title, company name, location, application date (user TZ), application link, application ID, platform, match %, resume used, "Track" button |
| `application_needs_you` | NEEDS_USER, or READY (assisted/handoff) | `Action needed: finish your {company} application` | Reasons (CAPTCHA, login, question), "Finish application" button |
| `daily_summary` | 08:00 Asia/Kolkata (per-user TZ in P1) if activity in 24 h | `Today: N applications submitted[, M interviews]` | Submitted / need you / interviews / rejected, top applications, skill gaps |
| `weekly_summary` | Mondays 09:00 | `This week: …` | Same, 7-day window + trend |

Plain-text part mirrors the spec exactly:
```
Application Submitted Successfully

Job Title: Senior Full Stack Engineer
Company Name: Foo
Location: Remote – India
Application Date: 28 Nov 2026, 3:34 pm
Application Link: https://job-boards.greenhouse.io/foo/jobs/123
Application ID: AA-7K2M9Q
```

## 12.2 Delivery pipeline
```mermaid
flowchart LR
  EV[Domain event] --> NQ[notify.email queue<br/>jobId = template:applicationId]
  NQ --> NW[notify worker]
  NW --> OB[(Notification outbox<br/>dedupeKey UNIQUE)]
  OB -->|status != sent| SG[SendGrid v3 /mail/send]
  SG --> WH[Event webhook: delivered, bounce, spam] --> SUP[(suppression list)]
```
- **Exactly-once-ish**: deterministic BullMQ jobId + `Notification.dedupeKey` unique row; a resend checks `status = sent`.
- **Deliverability**: dedicated sending domain with SPF, DKIM, DMARC (`p=quarantine`), separate IP pools for transactional vs summaries, `List-Unsubscribe` + one-click header on summaries, bounce/complaint webhook → suppression.
- **Privacy**: click tracking off (job links stay readable, no redirect tracking); no resume contents in email.
- **White-label**: tenant `branding` (logo, color, product name) and `emailFrom`/SendGrid subuser per tenant.
- **Preferences**: per-template toggles in Settings; transactional "submitted" mails can be batched into a digest if the user prefers (high-volume users).
- **Compliance**: physical address in footer, unsubscribe for non-transactional mail (CAN-SPAM, GDPR, India DPDP).
