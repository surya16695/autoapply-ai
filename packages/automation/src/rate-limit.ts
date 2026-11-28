/**
 * Politeness limits for parallel browser workers. Enforced in Redis by the worker
 * (see apps/worker/src/queues/apply.ts) — these are the per-key budgets.
 *
 *  - per ATS host: avoid hammering one vendor (all Greenhouse boards share infra)
 *  - per employer board: employers notice bursts; spread a user's applications out
 *  - per user: mirrors ApplyPolicy.dailyCap, enforced again at the browser layer
 */
export const LIMITS = {
  perAtsHostPerMinute: { greenhouse: 30, lever: 20, ashby: 20, smartrecruiters: 15, workday: 10, unknown: 5 } as Record<string, number>,
  perEmployerBoardPerHour: 20,
  perUserConcurrent: 2,
};

export function limiterKeys(ats: string, board: string | undefined, userId: string) {
  return {
    host: `rl:ats:${ats}`,
    board: `rl:board:${ats}:${board ?? "unknown"}`,
    user: `rl:user:${userId}:concurrent`,
  };
}

/** Small jittered delay between field interactions so client-side validation and autosave settle. */
export function humanPaceMs(min = 120, max = 450, rnd = Math.random): number {
  return Math.round(min + (max - min) * rnd());
}
