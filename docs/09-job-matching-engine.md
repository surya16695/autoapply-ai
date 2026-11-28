# 10. Job Matching Engine Design

Code: `packages/core/src/matcher.ts`, `embeddings.ts`, `apps/worker/src/jobs/match.ts`, `packages/db/src/index.ts#nearestJobs`.

## 10.1 Pipeline
```mermaid
flowchart LR
  R[Resume embedding] --> ANN[Stage 1: ANN retrieval<br/>pgvector HNSW, cosine, k=300<br/>same embedding model only]
  ANN --> HF[Stage 2: hard filters<br/>excluded company, work mode,<br/>location, salary floor, level]
  HF --> SC[Stage 3: hybrid score 0-100]
  SC --> GAP[Skill-gap analysis]
  SC --> POL[Stage 4: policy decide]
  POL -->|submit| AQ[apply queue]
  POL -->|queue_for_review| RQ[Ready / needs you]
  POL -->|skip| X[stored with reasons]
```

## 10.2 Embeddings
| Option | Model | Dim | Use |
|---|---|---|---|
| Hosted | OpenAI `text-embedding-3-small` | 1536 | Default at launch (quality, zero ops) |
| Self-hosted | `all-MiniLM-L6-v2` / `bge-small` via `services/embeddings` | 384 → zero-padded 1536 | Cost at scale |
| Fallback | `HashingEmbedder` (feature hashing of uni+bigrams) | 1536 | Tests, outages |

Embedding text: resume = titles + skills + summary + top-3 roles' bullets; job = title + extracted skills + first 4k chars of description. Raw cosine is **calibrated per model** (`CALIBRATIONS[model] = {floor, ceil}`) fitted on a labelled sample, so the semantic component means the same thing whichever model is active.

## 10.3 Scoring formula
```
score = 100 × Σ wᵢ·sᵢ / Σ wᵢ        (0 if any hard filter fails)

s_semantic   = clamp((cos − floor) / (ceil − floor))
s_skills     = (|matched| + 0.5) / (|required| + 1)         # Laplace-smoothed coverage
s_title      = clamp(1.4 × max(J(job, targetTitles), 0.85·J(job, pastTitles)))   # J = token Jaccard
s_location   = 1 remote | 1 preferred city | 0.7 unknown | 0 → hard fail
s_salary     = 1 meets min | 0.5 within 10% | 0.7 unknown | <90% of min → hard fail
s_experience = 1 same level | .75 one below (over-qualified) | .6 stretch | .3/.1 far

default w = { semantic .35, skills .30, title .15, location .08, salary .05, experience .07 }
```
Weights are per-tenant configurable and A/B tested against the north-star (interview rate). Phase 2 replaces the linear blend with a learned ranker (LightGBM/LambdaMART) trained on outcomes (viewed/interview/rejected), keeping the same features for explainability.

## 10.4 Pseudocode
```text
function matchUser(user):
  resume  ← latest parsed ORIGINAL resume (embedding source)
  used    ← latest ATS_OPTIMIZED resume or resume
  if no consent(AI_PROCESSING) or policy.paused: return
  cands   ← pgvector.knn(resume.embedding, k=300, where open AND same model)
  history ← fingerprints(user), submittedToday(user), companyApps30d(user)
  for search in user.activeSearches:
    prefs ← search
    for job in cands:
      m ← scoreMatch(resume, job, prefs, calibration(model))
      target ← resolveTarget(job.url)                # ats | board, mode
      d ← decide(job, m, target.mode, policy, history)
      upsert JobMatch(user, job, m, d)
      if d = skip: continue
      app ← insert Application(idempotencyKey = user:fingerprint(job))   # unique → no dupes
      if conflict: continue
      if d = submit: enqueue(apply.browser | apply.api, app)
      else: enqueue(notify.ready, app)

function decide(job, m, mode, policy, history):
  if not m.eligible:                     return skip(m.hardFilterFailures)
  if m.score < policy.minMatchScore:     return skip("below threshold")
  if fingerprint(job) ∈ history:         return skip("duplicate")
  if companyApps30d(job.company) ≥ cap:  return skip("company cap")
  if history.submittedToday ≥ dailyCap:  return review("daily cap")
  if mode ∈ {api_submit, browser_submit} and policy.autoSubmit and consent(AUTO_SUBMIT):
                                         return submit(mode)
  return review(mode)
```

## 10.5 Skill-gap analysis
Across eligible matches, count each missing skill: `share = jobs_missing_skill / eligible_jobs`. Top 5 shown on dashboard and in weekly summary ("Learning Kafka would unlock 14 % more of your matches"). Per-job gaps are shown on job cards and the application detail.

## 10.6 Duplicate detection
`fingerprint = sha256(normalize(company − legal suffixes) | normalize(title − seniority abbreviations, parentheses) | normalize(location))[:32]` catches the same job cross-posted on several boards; `canonicalUrl` strips tracking params; `Application.idempotencyKey` makes duplicates impossible even with concurrent workers.

## 10.7 Evaluation
Offline: labelled set of (resume, job, relevant?) pairs → NDCG@20, precision@threshold. Online: interview rate by score bucket (score should be monotonic with outcomes), employer complaint rate, user "not relevant" feedback.
