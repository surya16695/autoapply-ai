"""Self-hosted embedding sidecar (sentence-transformers). POST /embed {"texts": [...]} -> {"vectors": [...]}"""
import os

from fastapi import FastAPI
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer

MODEL = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
model = SentenceTransformer(MODEL)
app = FastAPI(title="autoapply-embeddings")


class EmbedRequest(BaseModel):
    texts: list[str] = Field(max_length=256)


@app.post("/embed")
def embed(req: EmbedRequest):
    vectors = model.encode(req.texts, normalize_embeddings=True, batch_size=32).tolist()
    return {"model": MODEL, "vectors": vectors}


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL}
