import { tokenize } from "./text.ts";

/**
 * Embedding abstraction. Production implementations:
 *  - `OpenAIEmbedder` (text-embedding-3-small, 1536d) — hosted
 *  - `SentenceTransformerEmbedder` (all-MiniLM-L6-v2 / bge-small via a Python sidecar, 384d) — self-hosted, cheapest at scale
 * Vectors are stored in PostgreSQL via pgvector (HNSW index); Elasticsearch handles BM25 + filters.
 *
 * `HashingEmbedder` is a deterministic, dependency-free fallback used in tests, local dev,
 * and as a degraded mode when the embedding provider is down.
 */
export interface Embedder {
  readonly model: string;
  readonly dimensions: number;
  /** Typical cosine for unrelated (floor) vs near-identical (ceil) resume/job pairs; used to rescale. */
  readonly calibration: SimilarityCalibration;
  embed(texts: string[]): Promise<number[][]>;
}

export interface SimilarityCalibration {
  floor: number;
  ceil: number;
}

/** Calibrations measured on a labelled resume/job sample; re-fit when the model changes. */
export const CALIBRATIONS: Record<string, SimilarityCalibration> = {
  "hashing-v1": { floor: 0.05, ceil: 0.45 },
  "text-embedding-3-small": { floor: 0.2, ceil: 0.75 },
  "all-MiniLM-L6-v2": { floor: 0.15, ceil: 0.8 },
};

function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export class HashingEmbedder implements Embedder {
  readonly model = "hashing-v1";
  readonly calibration = CALIBRATIONS["hashing-v1"];
  readonly dimensions: number;
  constructor(dimensions = 512) {
    this.dimensions = dimensions;
  }
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedOne(t));
  }
  embedOne(text: string): number[] {
    const v = new Array<number>(this.dimensions).fill(0);
    const toks = tokenize(text);
    const feats = [...toks, ...toks.slice(1).map((t, i) => `${toks[i]}_${t}`)];
    for (const f of feats) {
      const h = fnv1a(f);
      v[h % this.dimensions] += (h & 0x80000000) === 0 ? 1 : -1;
    }
    return l2normalize(v);
  }
}

export function l2normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n === 0 ? v : v.map((x) => x / n);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error(`dimension mismatch ${a.length} vs ${b.length}`);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Text used to embed a resume: emphasizes titles, skills, and recent experience. */
export function resumeEmbeddingText(r: {
  jobTitles: string[];
  skills: string[];
  summary?: string;
  experience: { title: string; bullets: string[] }[];
}): string {
  return [
    `Titles: ${r.jobTitles.join(", ")}`,
    `Skills: ${r.skills.join(", ")}`,
    r.summary ?? "",
    ...r.experience.slice(0, 3).map((e) => `${e.title}. ${e.bullets.slice(0, 5).join(" ")}`),
  ].join("\n");
}

export function jobEmbeddingText(j: { title: string; description: string; requiredSkills?: string[] }): string {
  return [`Title: ${j.title}`, `Skills: ${(j.requiredSkills ?? []).join(", ")}`, j.description.slice(0, 4000)].join(
    "\n",
  );
}
