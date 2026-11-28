import { CALIBRATIONS, HashingEmbedder, l2normalize, type Embedder } from "@autoapply/core";
import { env } from "./env.ts";

class OpenAIEmbedder implements Embedder {
  readonly model = "text-embedding-3-small";
  readonly dimensions = 1536;
  readonly calibration = CALIBRATIONS["text-embedding-3-small"];
  async embed(texts: string[]) {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.openaiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, input: texts }),
    });
    if (!res.ok) throw new Error(`openai embeddings ${res.status}`);
    const body = (await res.json()) as { data: { embedding: number[] }[] };
    return body.data.map((d) => d.embedding);
  }
}

/** Self-hosted sentence-transformers sidecar (services/embeddings, FastAPI). Padded to 1536 for one pgvector column. */
class SentenceTransformerEmbedder implements Embedder {
  readonly model = "all-MiniLM-L6-v2";
  readonly dimensions = 1536;
  readonly calibration = CALIBRATIONS["all-MiniLM-L6-v2"];
  async embed(texts: string[]) {
    const res = await fetch(`${env.embeddingServiceUrl}/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts }),
    });
    if (!res.ok) throw new Error(`embedding service ${res.status}`);
    const { vectors } = (await res.json()) as { vectors: number[][] };
    return vectors.map((v) => l2normalize([...v, ...new Array(this.dimensions - v.length).fill(0)]));
  }
}

export function createEmbedder(): Embedder {
  switch (env.embeddingProvider) {
    case "openai":
      return new OpenAIEmbedder();
    case "sentence-transformers":
      return new SentenceTransformerEmbedder();
    default:
      return new HashingEmbedder(1536);
  }
}
