/**
 * Transactional email templates. Plain functions → { subject, html, text } so they are
 * trivially testable and brandable per tenant (white-label). Production can swap the HTML
 * for react-email components without changing callers.
 */
export interface Brand {
  productName: string;
  primary: string; // hex
  logoUrl?: string;
  appUrl: string;
  supportEmail: string;
  postalAddress: string; // CAN-SPAM requires a physical address in commercial mail footers
}

export const DEFAULT_BRAND: Brand = {
  productName: "AutoApply AI",
  primary: "#4f46e5",
  appUrl: "https://app.autoapply.ai",
  supportEmail: "support@autoapply.ai",
  postalAddress: "AutoApply AI, Bengaluru, India",
};

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

export interface ApplicationEmailData {
  applicationId: string; // public id, e.g. AA-7K2M9Q
  jobTitle: string;
  company: string;
  location?: string;
  appliedAt: Date;
  applicationUrl: string;
  platform: string;
  matchScore: number;
  resumeLabel: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function fmtDate(d: Date, tz = "Asia/Kolkata") {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(d);
}

function layout(brand: Brand, title: string, body: string, unsubscribeUrl: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;border:1px solid #e5e7eb">
<tr><td style="padding:20px 24px;border-bottom:1px solid #e5e7eb">${brand.logoUrl ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.productName)}" height="28">` : `<strong style="color:${brand.primary};font-size:16px">${esc(brand.productName)}</strong>`}</td></tr>
<tr><td style="padding:24px"><h1 style="margin:0 0 16px;font-size:20px">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280">${esc(brand.postalAddress)} · <a href="${esc(unsubscribeUrl)}" style="color:#6b7280">Email preferences</a></td></tr>
</table></td></tr></table></body></html>`;
}

function row(label: string, value: string) {
  return `<tr><td style="padding:6px 0;color:#6b7280;width:140px">${esc(label)}</td><td style="padding:6px 0">${value}</td></tr>`;
}

function button(brand: Brand, href: string, label: string) {
  return `<p style="margin:24px 0 0"><a href="${esc(href)}" style="background:${brand.primary};color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;display:inline-block">${esc(label)}</a></p>`;
}

export function applicationSubmitted(d: ApplicationEmailData, brand = DEFAULT_BRAND, tz?: string): Rendered {
  const subject = `Application submitted: ${d.jobTitle} at ${d.company}`;
  const when = fmtDate(d.appliedAt, tz);
  const body = `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px">
${row("Job title", esc(d.jobTitle))}${row("Company", esc(d.company))}${row("Location", esc(d.location ?? "—"))}
${row("Applied", esc(when))}${row("Platform", esc(d.platform))}${row("Match score", `${d.matchScore}%`)}
${row("Resume used", esc(d.resumeLabel))}${row("Application ID", `<code>${esc(d.applicationId)}</code>`)}
${row("Job link", `<a href="${esc(d.applicationUrl)}">View posting</a>`)}</table>
${button(brand, `${brand.appUrl}/applications/${d.applicationId}`, "Track this application")}`;
  const text = [
    "Application Submitted Successfully",
    "",
    `Job Title: ${d.jobTitle}`,
    `Company Name: ${d.company}`,
    `Location: ${d.location ?? "-"}`,
    `Application Date: ${when}`,
    `Application Link: ${d.applicationUrl}`,
    `Application ID: ${d.applicationId}`,
    `Match score: ${d.matchScore}%  |  Resume: ${d.resumeLabel}`,
    "",
    `Track it: ${brand.appUrl}/applications/${d.applicationId}`,
  ].join("\n");
  return { subject, html: layout(brand, "Application Submitted Successfully", body, `${brand.appUrl}/settings/notifications`), text };
}

export function applicationNeedsYou(d: ApplicationEmailData & { reasons: string[] }, brand = DEFAULT_BRAND): Rendered {
  const subject = `Action needed: finish your ${d.company} application`;
  const reasons = d.reasons.map((r) => `<li>${esc(r)}</li>`).join("");
  const body = `<p style="font-size:14px">We prepared your application for <strong>${esc(d.jobTitle)}</strong> at <strong>${esc(d.company)}</strong> (match ${d.matchScore}%) but stopped before submitting because:</p>
<ul style="font-size:14px">${reasons}</ul><p style="font-size:14px">Your tailored resume and answers are ready — it takes about a minute to finish.</p>
${button(brand, `${brand.appUrl}/applications/${d.applicationId}`, "Finish application")}`;
  const text = `Action needed for ${d.jobTitle} at ${d.company}:\n- ${d.reasons.join("\n- ")}\n\nFinish: ${brand.appUrl}/applications/${d.applicationId}`;
  return { subject, html: layout(brand, "Your application needs you", body, `${brand.appUrl}/settings/notifications`), text };
}

export interface SummaryData {
  period: "daily" | "weekly";
  rangeLabel: string;
  submitted: number;
  needsYou: number;
  interviews: number;
  rejected: number;
  topMatches: { jobTitle: string; company: string; score: number; status: string }[];
  skillGaps: string[];
}

export function summary(d: SummaryData, brand = DEFAULT_BRAND): Rendered {
  const title = d.period === "daily" ? "Your daily job search summary" : "Your weekly job search summary";
  const subject = `${d.period === "daily" ? "Today" : "This week"}: ${d.submitted} applications submitted${d.interviews ? `, ${d.interviews} interview${d.interviews > 1 ? "s" : ""}` : ""}`;
  const stat = (n: number, l: string) => `<td style="text-align:center;padding:8px"><div style="font-size:22px;font-weight:600">${n}</div><div style="font-size:12px;color:#6b7280">${esc(l)}</div></td>`;
  const rows = d.topMatches
    .slice(0, 10)
    .map((m) => `<tr><td style="padding:6px 0">${esc(m.jobTitle)} · ${esc(m.company)}</td><td style="padding:6px 0;text-align:right">${m.score}%</td><td style="padding:6px 0 6px 12px;color:#6b7280">${esc(m.status)}</td></tr>`)
    .join("");
  const body = `<p style="font-size:13px;color:#6b7280;margin-top:0">${esc(d.rangeLabel)}</p>
<table role="presentation" width="100%"><tr>${stat(d.submitted, "Submitted")}${stat(d.needsYou, "Need you")}${stat(d.interviews, "Interviews")}${stat(d.rejected, "Rejected")}</tr></table>
${rows ? `<h2 style="font-size:15px;margin:20px 0 8px">Applications</h2><table role="presentation" width="100%" style="font-size:14px">${rows}</table>` : ""}
${d.skillGaps.length ? `<p style="font-size:14px;margin-top:16px"><strong>Skills that would unlock more matches:</strong> ${d.skillGaps.map(esc).join(", ")}</p>` : ""}
${button(brand, `${brand.appUrl}/dashboard`, "Open dashboard")}`;
  const text = `${title} (${d.rangeLabel})\nSubmitted: ${d.submitted}\nNeed you: ${d.needsYou}\nInterviews: ${d.interviews}\nRejected: ${d.rejected}\n\n${d.topMatches.map((m) => `- ${m.jobTitle} at ${m.company} (${m.score}%) — ${m.status}`).join("\n")}`;
  return { subject, html: layout(brand, title, body, `${brand.appUrl}/settings/notifications`), text };
}
