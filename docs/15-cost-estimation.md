# 17. Cost Estimation

> Order-of-magnitude planning numbers in USD/month, built from stated assumptions. Unit prices for cloud, LLM, embedding and email providers change often — **re-price against current vendor price sheets before budgeting**. The model is what matters: change the assumptions, the totals follow.

## 17.1 Assumptions (launch scale)
| Driver | Value |
|---|---|
| Registered users | 100,000 |
| Monthly active | 30,000 |
| Resume parses / month | 40,000 (new + re-uploads + tailoring) |
| Job listings active | 2–5 M; ~150k new/updated per day |
| Applications attempted / month | 1.2 M (≈ 40k/day) |
| Avg browser session | 60 s |
| Emails / month | ~2 M (per-application + summaries) |

## 17.2 Infrastructure
| Item | Sizing | Est. / month |
|---|---|---|
| EKS control plane + web (3–8 × 1 vCPU/2 GB) | on-demand | $400–700 |
| Workers (ai/match/ingest/notify) | 6–12 × 1 vCPU | $300–600 |
| **Selenium Chrome nodes** | 40k sessions/day × 60 s ≈ 670 session-hours/day; 2 sessions/node, spot | **$900–1,800** |
| Aurora PostgreSQL (writer + 2 readers, ~r6g.2xlarge class) + storage | 30–60 GB vectors + data | $1,800–3,000 |
| ElastiCache Redis Multi-AZ | 2 × medium | $250–400 |
| OpenSearch (3 nodes) | job search | $500–900 |
| S3 + KMS + CloudFront + WAF | resumes, evidence | $200–400 |
| NAT + data transfer | worker egress | $300–600 |
| Observability (managed Prometheus/Grafana, logs) | | $300–600 |
| **Infra subtotal** | | **≈ $5k–9k** |

## 17.3 AI
| Item | Volume | Est. / month |
|---|---|---|
| Resume structured parse (Claude, ~6k in / 1.5k out tokens) | 40k | $1.5k–3k |
| Bullet optimisation | 40k | $1k–2k |
| Cover letters (~3k in / 300 out) | 300k (only where forms ask) | $3k–6k |
| Embeddings — hosted (jobs 4.5 M updates × ~800 tokens + resumes) | | $100–400 |
| Embeddings — self-hosted alternative | 1–2 GPU or CPU pods | $300–800 |
| **AI subtotal** | | **≈ $6k–11k** |
Levers: prompt caching for system prompts, smaller model for parsing, cover letters only when requested by the form, batch API for non-interactive jobs.

## 17.4 SaaS & other
| Item | Est. / month |
|---|---|
| SendGrid (≈2 M emails, dedicated IP) | $300–600 |
| Stripe | ~2.9 % + fees of revenue (pass-through) |
| Error tracking / uptime / security tooling | $300–800 |
| Domains, legal/compliance tooling, DPIA support | $500–1,500 |

## 17.5 Total & unit economics
| | Low | High |
|---|---|---|
| Monthly run-rate at 100k registered / 30k MAU | **~$13k** | **~$24k** |
| Cost per MAU | ~$0.45 | ~$0.80 |
| Cost per attempted application | ~$0.011 | ~$0.020 |

With Pro at ₹999 (~$12) and a 6–8 % paid conversion of MAU (1.8k–2.4k subscribers ≈ $22k–29k MRR), launch scale is around break-even on infrastructure + AI; margin improves with self-hosted embeddings, cheaper parsing models and white-label contracts.

## 17.6 MVP / beta stage (≤ 2k users)
Single small EKS (or ECS/Fly), db.t4g.large-class Postgres, 4–8 Chrome nodes, modest LLM usage: **≈ $800–1,500 / month**.
