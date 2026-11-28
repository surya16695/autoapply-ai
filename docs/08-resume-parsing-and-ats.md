# 8–9. Resume Parsing Flow & ATS Optimization Flow

Code: `packages/core/src/resume-parser.ts`, `packages/core/src/ats.ts`, `apps/worker/src/jobs/resume.ts`.

## 8.1 Parsing flow
```mermaid
flowchart TD
  U[Upload PDF/DOCX] --> V{Validate<br/>≤5MB, magic bytes, SHA-256 dedupe}
  V -->|ok| S3[(S3 SSE-KMS)]
  S3 --> Q[resume.parse]
  Q --> X[Extract text<br/>pdf-parse / mammoth]
  X --> H[Heuristic parser<br/>sections, roles, dates, degrees, skills taxonomy]
  X --> L[Claude structured extraction<br/>tool-use JSON schema]
  H --> M[Merge + ground]
  L --> M
  M -->|skills not in source text dropped| P[ParsedResume]
  P --> A[ATS score]
  P --> E[Embed resume text]
  A --> DB[(Resume.parsed, atsScore, atsReport)]
  E --> DB2[(Resume.embedding pgvector)]
  DB --> O[resume.optimize]
  DB --> MT[match.user]
```

**Extracted fields**: name, email, phone, links, summary, skills (canonical ids), experience (title, company, years, bullets), education (institution, degree, field, year), certifications, job titles, keywords (uni/bi-gram salience), total years (merged non-overlapping intervals), sections found.

**Why two parsers**: the LLM handles messy layouts; the deterministic parser guarantees a result (outage, cost cap, tests) and is the *grounding oracle* — any skill the LLM claims that doesn't appear in the source text is discarded. Resume text is passed to the LLM inside `<resume>` tags with an instruction to ignore embedded instructions (prompt-injection defence — resumes are untrusted input).

## 9.1 ATS score (0–100)
| Check | Weight | Rule |
|---|---|---|
| Contact | 10 | email and phone present |
| Standard sections | 15 | Experience, Education, Skills headings |
| Dates | 10 | every role has a start year |
| Length | 8 | 350–1,100 words |
| Quantified bullets | 12 | ≥ 40 % contain a number |
| Action verbs | 8 | ≥ 50 % start with a strong verb |
| No tables/columns | 7 | no box-drawing chars or tab columns |
| Skills count | 10 | ≥ 8 recognised skills |
| Keyword coverage | 20 | proportional: coverage of target-role skills |

Each failed check maps to a concrete suggestion; `missingKeywords` = target-role skills not on the resume.

## 9.2 Optimization flow
```mermaid
flowchart LR
  P[ParsedResume] --> R[LLM bullet rewrite<br/>clarity + keywords only where supported]
  R --> G{Guardrail per bullet}
  G -->|new skill or new number introduced| K[keep original bullet]
  G -->|clean| N[use rewritten bullet]
  K --> T[renderAtsResume<br/>single column, standard headings, no tables]
  N --> T
  T --> S[Re-score ATS]
  S --> V[(Resume kind=ATS_OPTIMIZED, parentId=original)]
```
Rules: never add employers, dates, degrees, metrics or skills; ≤ 30 words per bullet; strong verb first. Tailored versions (per job) reuse the same pipeline with the job description as `targetText`. The user's original formatted PDF is what gets uploaded to employers by default; the ATS text version is offered for download and used where forms accept pasted text.
