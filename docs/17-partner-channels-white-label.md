# Partner Channels & White-Label Strategy

How AutoApply AI gets applications into platforms that don't allow candidate-side automation — legitimately.

## Why
None of LinkedIn, Indeed/Glassdoor, ZipRecruiter, Monster, Naukri or Wellfound offers a sanctioned way for a candidate-side tool to submit applications; their apply integrations serve **employers and their ATS/recruiting partners**. Greenhouse and Lever accept API submissions only with an employer-issued key. ([research](research/platform-automation-rules-2026.md))

So the path into those channels is to *be* (or serve) the party those programs are built for.

## Three channels
| # | Channel | Who pays | How applications flow | What's needed |
|---|---|---|---|---|
| 1 | **Consumer** (launch) | Job seeker (Free/Pro) | Selenium on employer career sites; handoff for job boards | This repo as-is |
| 2 | **White-label for agencies / outplacement / universities** | The organisation (per seat) | Same engine under their brand; they act as the candidate's recruiter; apply for ATS/board partner programs as their platform | `Tenant` (branding, domain, sender), partner API, SSO |
| 3 | **Employer-authorised** | Employer (per hire / subscription) or free as quality channel | `api_submit` via employer's Greenhouse/Lever key; Greenhouse Candidate Ingestion as approved partner | `EmployerIntegration` (encrypted key per board) |

## White-label implementation (in repo)
- `Tenant` model: `slug` (subdomain), `customDomain`, `kind`, `branding { productName, primary, logoUrl, supportEmail }`, `emailFrom`, `sendgridSubuser`, `features`.
- `currentTenant()` resolves tenant from Host (custom domain → subdomain → default).
- Root layout injects `--brand-primary`; product name in metadata, nav, landing, emails.
- Users are unique per tenant (`@@unique([tenantId, email])`).
- `EmployerIntegration` per tenant upgrades that employer's jobs to `api_submit`.

## Next steps to activate channels 2 & 3
1. Partner API (`/api/v1/tenants/...`) + webhooks; tenant admin console (seats, branding, keys).
2. SSO (SAML/OIDC) for organisations; per-tenant data residency.
3. Apply to partner programs as a recruiting platform (LinkedIn Talent Solutions partner, Indeed ATS/partner integrations, Greenhouse partner) — each has its own review; budget months, not weeks.
4. Employer pitch: "Only ≥ 80 % matches, capped volume, no fabricated resumes, full audit trail" → request a Job Board API key for their board.
5. Licensed job data: affiliate/publisher feeds (e.g. Adzuna, Careerjet affiliate APIs, programmatic job-ad networks, Monster/BOLD partnership) — check each program's terms for reuse in an apply product.
