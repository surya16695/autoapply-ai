# 14. Deployment Architecture

## 14.1 AWS topology (ap-south-1 primary; eu-central-1 for EU tenants)
```mermaid
flowchart TB
  DNS[Route 53] --> CF[CloudFront + WAF + ACM]
  CF --> ALB[ALB public subnets]
  subgraph VPC["VPC (3 AZs)"]
    ALB --> EKS
    subgraph EKS["EKS cluster (Karpenter nodes)"]
      WEB[web Deployment<br/>HPA 3–20]
      WA[worker-apply<br/>KEDA 1–30]
      WAI[worker-ai/match/ingest]
      WN[worker-notify x1]
      HUB[Selenium hub]
      NODES[Chrome nodes<br/>KEDA 1–60, spot]
      EMB[embeddings svc<br/>optional]
    end
    EKS --> RDS[(Aurora PostgreSQL 16<br/>writer + 2 readers, pgvector)]
    EKS --> EC[(ElastiCache Redis<br/>Multi-AZ)]
    EKS --> OS[(OpenSearch)]
    EKS --> NAT[NAT GW → ATS sites, APIs]
  end
  EKS --> S3[(S3 + KMS)]
  EKS --> SM[Secrets Manager]
  EKS --> AMP[Prometheus → Grafana]
```

## 14.2 Environments & delivery
| Env | Purpose | Notes |
|---|---|---|
| local | `pnpm infra:up` (docker-compose: PG+pgvector, Redis, MinIO, Mailpit, Selenium Grid) | `DRY_RUN_APPLY=true` by default |
| preview | Per-PR web deploy | Seeded data, no real submissions |
| staging | Full stack, prod-like | Daily adapter dry-run canaries against live forms |
| production | Multi-AZ | Blue/green web, rolling workers |

Pipeline: GitHub Actions → test, typecheck, gitleaks, Trivy → build images (web, worker, embeddings) → sign (cosign) → push to ECR/GHCR → Argo CD syncs Kustomize overlays (`infra/k8s/base` + `overlays/{staging,prod}`) → Prisma migrations as a pre-sync Job (expand/contract pattern, never destructive in one release).

## 14.3 Scaling policies
| Workload | Scaler | Signal |
|---|---|---|
| web | HPA | CPU 65 % |
| worker-apply | KEDA redis | `bull:apply.browser:wait` length / 20 |
| Chrome nodes | KEDA selenium-grid | pending session queue; spot instances, 2 sessions/node, 2 GB shm |
| worker-ai | KEDA redis | `resume.parse` + `resume.optimize` |
| match/ingest | KEDA redis | queue lengths; ingest throttled hourly per board |
| RDS | Aurora auto-scaling readers | CPU / connections (PgBouncer/RDS Proxy in front) |

## 14.4 Observability
- Metrics: Prometheus (BullMQ exporter: queue depth, latency, failures; app metrics: applications submitted by ATS/mode, needs-user rate, adapter success rate, match latency, LLM tokens/cost) → Grafana dashboards + alerts (PagerDuty).
- Logs: structured JSON → Loki/CloudWatch, PII-scrubbed.
- Traces: OpenTelemetry (web → queue → worker spans).
- SLOs: web availability 99.9 %; parse p95 < 60 s; submission success ≥ 85 % of attempted browser_submit.

## 14.5 DR
Aurora PITR 14 d + cross-region snapshot copy; S3 CRR for resumes; Redis is rebuildable (scheduler re-enqueues idempotently). RPO 15 min, RTO 2 h.
