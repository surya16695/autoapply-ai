/**
 * Redirect resolver: turns any job link into the employer's own application target.
 *
 *   boards.greenhouse.io/acme/jobs/123          -> greenhouse, same URL
 *   acme.com/careers?gh_jid=123                 -> greenhouse, boards.greenhouse.io/embed/job_app?for=<board>&token=123 (board needed)
 *   jobs.lever.co/acme/<uuid>                   -> lever, .../<uuid>/apply
 *   jobs.ashbyhq.com/acme/<uuid>                -> ashby, .../<uuid>/application
 *   jobs.smartrecruiters.com/Acme/<id>-title    -> smartrecruiters
 *   acme.wd5.myworkdayjobs.com/...              -> workday (needs candidate account → assisted)
 *   linkedin.com / indeed.com / naukri.com ...  -> board: use the listing's external
 *                                                 "apply on company site" URL if the feed
 *                                                 supplied one, else handoff to the user.
 */
export type AtsKind = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workday" | "unknown";
export type BoardKind = "linkedin" | "indeed" | "glassdoor" | "ziprecruiter" | "monster" | "naukri" | "wellfound";

export type ResolvedTarget =
  | { type: "ats"; ats: AtsKind; applyUrl: string; board?: string; jobId?: string; mode: "browser_submit" | "assisted" }
  | { type: "board"; board: BoardKind; mode: "handoff"; url: string };

const BOARD_HOSTS: [RegExp, BoardKind][] = [
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)indeed\.(com|co\.\w+|\w+)$/, "indeed"],
  [/(^|\.)glassdoor\.(com|co\.\w+|\w+)$/, "glassdoor"],
  [/(^|\.)ziprecruiter\.(com|co\.uk|in)$/, "ziprecruiter"],
  [/(^|\.)monster\.(com|co\.uk|\w+)$/, "monster"],
  [/(^|\.)naukri\.com$/, "naukri"],
  [/(^|\.)wellfound\.com$|(^|\.)angel\.co$/, "wellfound"],
];

function stripTracking(u: URL): URL {
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref|source|trk|lever-|gh_src)/i.test(k)) u.searchParams.delete(k);
  u.hash = "";
  return u;
}

export function resolveTarget(rawUrl: string, opts: { externalApplyUrl?: string; greenhouseBoard?: string } = {}): ResolvedTarget {
  let u: URL;
  try {
    u = stripTracking(new URL(rawUrl));
  } catch {
    throw new Error(`invalid job url: ${rawUrl}`);
  }
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);

  const board = BOARD_HOSTS.find(([re]) => re.test(host))?.[1];
  if (board) {
    if (opts.externalApplyUrl) {
      const inner = resolveTarget(opts.externalApplyUrl, opts);
      if (inner.type === "ats") return inner;
    }
    return { type: "board", board, mode: "handoff", url: u.toString() };
  }

  if (/(^|\.)greenhouse\.io$/.test(host)) {
    // boards.greenhouse.io/{board}/jobs/{id}  |  job-boards.greenhouse.io/{board}/jobs/{id}
    const i = parts.indexOf("jobs");
    const b = i > 0 ? parts[i - 1] : u.searchParams.get("for") ?? undefined;
    const id = i >= 0 ? parts[i + 1] : u.searchParams.get("token") ?? undefined;
    return { type: "ats", ats: "greenhouse", applyUrl: u.toString(), board: b, jobId: id, mode: "browser_submit" };
  }
  const ghJid = u.searchParams.get("gh_jid");
  if (ghJid) {
    const applyUrl = opts.greenhouseBoard
      ? `https://job-boards.greenhouse.io/${opts.greenhouseBoard}/jobs/${ghJid}`
      : u.toString(); // embedded form on the company site
    return { type: "ats", ats: "greenhouse", applyUrl, board: opts.greenhouseBoard, jobId: ghJid, mode: "browser_submit" };
  }

  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
    const [b, id] = parts;
    return { type: "ats", ats: "lever", applyUrl: `https://${host}/${b}/${id}/apply`, board: b, jobId: id, mode: "browser_submit" };
  }

  if (host === "jobs.ashbyhq.com") {
    const [b, id] = parts;
    return { type: "ats", ats: "ashby", applyUrl: `https://jobs.ashbyhq.com/${b}/${id}/application`, board: b, jobId: id, mode: "browser_submit" };
  }

  if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") {
    const [b, slug] = parts;
    const id = slug?.split("-")[0];
    return { type: "ats", ats: "smartrecruiters", applyUrl: u.toString(), board: b, jobId: id, mode: "browser_submit" };
  }

  if (/\.myworkdayjobs\.com$|\.myworkdaysite\.com$/.test(host)) {
    return { type: "ats", ats: "workday", applyUrl: u.toString(), board: host.split(".")[0], mode: "assisted" };
  }

  // Unknown company career page: try generic form filling, but never unattended.
  return { type: "ats", ats: "unknown", applyUrl: u.toString(), mode: "assisted" };
}
