import type { Fetch } from "./types.ts";

/** fetch with timeout, polite User-Agent, and exponential backoff on 429/5xx. */
export async function httpJson<T>(
  url: string,
  init: RequestInit = {},
  { fetchImpl = fetch as Fetch, retries = 3, timeoutMs = 15_000 } = {},
): Promise<T> {
  let attempt = 0;
  for (;;) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        ...init,
        signal: ctrl.signal,
        headers: { "User-Agent": "AutoApplyAI/1.0 (+https://autoapply.ai/bot)", Accept: "application/json", ...init.headers },
      });
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const retryAfter = Number(res.headers.get("retry-after")) || 2 ** attempt;
        await new Promise((r) => setTimeout(r, Math.min(retryAfter, 30) * 1000));
        attempt++;
        continue;
      }
      if (!res.ok) throw new HttpError(res.status, `${init.method ?? "GET"} ${url} -> ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function stripHtml(html: string): string {
  return html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<\/(p|li|h\d|div|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export function inferWorkMode(text: string): "remote" | "hybrid" | "onsite" | undefined {
  const t = text.toLowerCase();
  if (/\bhybrid\b/.test(t)) return "hybrid";
  if (/\bremote\b/.test(t)) return "remote";
  if (/\b(on-?site|in office|in-office)\b/.test(t)) return "onsite";
  return undefined;
}
