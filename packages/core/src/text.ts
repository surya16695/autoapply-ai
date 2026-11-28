const STOPWORDS = new Set(
  (
    "a an and are as at be been but by for from has have in into is it its of on or our that the their this to " +
    "was we were will with you your they them who what when where which while within over under about across " +
    "able ability strong excellent experience years year work working team teams using use including etc"
  ).split(" "),
);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9+#./\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(" ")
    .map((t) => t.replace(/^[.\-/]+|[.\-/]+$/g, ""))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/** Top-N salient terms by frequency (unigrams + bigrams), excluding stopwords. */
export function extractKeywords(text: string, limit = 30): string[] {
  const tokens = tokenize(text);
  const counts = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    counts.set(tokens[i], (counts.get(tokens[i]) ?? 0) + 1);
    if (i + 1 < tokens.length) {
      const bi = `${tokens[i]} ${tokens[i + 1]}`;
      counts.set(bi, (counts.get(bi) ?? 0) + 0.75);
    }
  }
  return [...counts.entries()]
    .filter(([t]) => !/^\d+$/.test(t))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([t]) => t);
}

export function jaccard(a: Iterable<string>, b: Iterable<string>): number {
  const A = new Set(a);
  const B = new Set(b);
  if (A.size === 0 && B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
