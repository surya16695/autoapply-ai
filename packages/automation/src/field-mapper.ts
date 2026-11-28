/**
 * Maps an application-form field (label / name / placeholder) to a value from the
 * candidate profile. Pure and deterministic so it can be unit-tested without a browser.
 *
 * Rules:
 *  - Known fields map from the profile.
 *  - Screening questions use the user's saved answers (exact, then fuzzy match).
 *  - EEO / demographic questions: only answered from saved answers if the user granted
 *    SENSITIVE_ANSWERS consent; otherwise choose "decline to self-identify" when offered,
 *    else leave blank (these are almost always optional by law).
 *  - A REQUIRED field we cannot answer → `needsUser`, the worker stops before submitting.
 *    We never guess or invent answers to required questions.
 */
export interface CandidateProfile {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  location?: string;
  currentCompany?: string;
  currentTitle?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  yearsExperience?: number;
  workAuthorization?: string;
  requiresSponsorship?: boolean;
  noticePeriodDays?: number;
  expectedSalary?: string;
  coverLetter?: string;
  screeningAnswers: Record<string, string>; // normalized question -> answer
  sensitiveConsent: boolean;
}

export interface FormField {
  label: string;
  name?: string;
  type: "text" | "email" | "tel" | "textarea" | "select" | "radio" | "checkbox" | "file" | "url" | "number";
  required: boolean;
  options?: string[];
}

export type FieldResolution =
  | { kind: "value"; value: string; source: string }
  | { kind: "file"; which: "resume" | "cover_letter" }
  | { kind: "skip"; reason: string }
  | { kind: "needsUser"; reason: string };

export function normQuestion(s: string): string {
  return s
    .toLowerCase()
    .replace(/\*|\(required\)|\(optional\)/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const EEO = /\b(gender|sex|race|ethnicity|hispanic|latino|veteran|disability|disabled|pronoun|sexual orientation|transgender|caste|religion)\b/;
const DECLINE = /decline|prefer not|don.?t wish|do not wish|not to (say|answer|disclose)/i;

function pickOption(options: string[] | undefined, want: string | boolean): string | undefined {
  if (!options?.length) return typeof want === "string" ? want : want ? "Yes" : "No";
  if (typeof want === "boolean") return options.find((o) => (want ? /^\s*yes\b/i : /^\s*no\b/i).test(o));
  const w = normQuestion(want);
  return options.find((o) => normQuestion(o) === w) ?? options.find((o) => normQuestion(o).includes(w) || w.includes(normQuestion(o)));
}

function tokenOverlap(a: string, b: string): number {
  const A = new Set(a.split(" ").filter((t) => t.length > 2));
  const B = new Set(b.split(" ").filter((t) => t.length > 2));
  if (!A.size || !B.size) return 0;
  let i = 0;
  for (const t of A) if (B.has(t)) i++;
  return i / Math.max(A.size, B.size);
}

export function resolveField(field: FormField, p: CandidateProfile): FieldResolution {
  const q = normQuestion(`${field.label} ${field.name ?? ""}`);
  const val = (value: string | undefined, source: string): FieldResolution =>
    value ? { kind: "value", value, source } : field.required ? { kind: "needsUser", reason: `missing ${source}` } : { kind: "skip", reason: `no ${source}` };

  if (field.type === "file") {
    if (/cover/.test(q)) return p.coverLetter ? { kind: "file", which: "cover_letter" } : field.required ? { kind: "needsUser", reason: "cover letter file required" } : { kind: "skip", reason: "no cover letter" };
    if (/resume|cv/.test(q)) return { kind: "file", which: "resume" };
  }

  // EEO first: never fall through to generic matching for demographic questions.
  if (EEO.test(q)) {
    const saved = p.sensitiveConsent ? p.screeningAnswers[normQuestion(field.label)] : undefined;
    if (saved) {
      const opt = pickOption(field.options, saved);
      if (opt) return { kind: "value", value: opt, source: "saved sensitive answer" };
    }
    const decline = field.options?.find((o) => DECLINE.test(o));
    if (decline) return { kind: "value", value: decline, source: "decline to self-identify" };
    return field.required ? { kind: "needsUser", reason: "required demographic question" } : { kind: "skip", reason: "demographic question" };
  }

  if (/\bfirst name\b|^first$|given name/.test(q)) return val(p.firstName, "first name");
  if (/\blast name\b|surname|family name/.test(q)) return val(p.lastName, "last name");
  if (/\b(full name|^name$|your name)\b/.test(q)) return val(`${p.firstName} ${p.lastName}`, "name");
  if (/e ?mail/.test(q)) return val(p.email, "email");
  if (/phone|mobile|contact number/.test(q)) return val(p.phone, "phone");
  if (/linkedin/.test(q)) return val(p.linkedinUrl, "LinkedIn URL");
  if (/github/.test(q)) return val(p.githubUrl, "GitHub URL");
  if (/portfolio|website|personal site/.test(q)) return val(p.portfolioUrl ?? p.githubUrl, "website");
  if (/current (company|employer)|^company$|org/.test(q)) return val(p.currentCompany, "current company");
  if (/current (title|role|position)/.test(q)) return val(p.currentTitle, "current title");
  if (/\b(location|city|where are you based)\b/.test(q) && field.type !== "radio") return val(p.location, "location");
  if (/sponsor/.test(q)) {
    if (p.requiresSponsorship === undefined) return field.required ? { kind: "needsUser", reason: "sponsorship answer unknown" } : { kind: "skip", reason: "sponsorship unknown" };
    return val(pickOption(field.options, p.requiresSponsorship), "sponsorship");
  }
  if (/authori[sz]ed to work|work authori[sz]ation|legally (eligible|allowed)/.test(q)) {
    if (!p.workAuthorization) return field.required ? { kind: "needsUser", reason: "work authorization unknown" } : { kind: "skip", reason: "work auth unknown" };
    return val(pickOption(field.options, field.options ? true : p.workAuthorization), "work authorization");
  }
  if (/notice period/.test(q)) return val(p.noticePeriodDays != null ? `${p.noticePeriodDays} days` : undefined, "notice period");
  if (/salary|compensation|ctc/.test(q)) return val(p.expectedSalary, "expected salary");
  if (/years of (professional )?experience|how many years/.test(q) && field.type !== "select") {
    return val(p.yearsExperience != null ? String(p.yearsExperience) : undefined, "years of experience");
  }
  if (/cover letter/.test(q)) return val(p.coverLetter, "cover letter");

  // Saved screening answers: exact, then best fuzzy match ≥ 0.6.
  const exact = p.screeningAnswers[normQuestion(field.label)];
  let saved = exact;
  if (!saved) {
    let best = 0;
    for (const [k, v] of Object.entries(p.screeningAnswers)) {
      const s = tokenOverlap(k, normQuestion(field.label));
      if (s > best && s >= 0.6) [best, saved] = [s, v];
    }
  }
  if (saved) {
    const opt = field.options ? pickOption(field.options, saved) : saved;
    if (opt) return { kind: "value", value: opt, source: exact ? "saved answer" : "saved answer (fuzzy)" };
  }

  if (/privacy|consent|terms|acknowledge|i agree|certify/.test(q) && field.type === "checkbox") {
    // Consent boxes on the employer's form are the candidate's own legal statement, so a
    // required one is always escalated to the user rather than ticked by the worker.
    return field.required ? { kind: "needsUser", reason: "employer consent checkbox" } : { kind: "skip", reason: "optional consent" };
  }

  return field.required ? { kind: "needsUser", reason: `unanswered required question: "${field.label}"` } : { kind: "skip", reason: "optional, unknown" };
}

/** Plan an entire form; `blocking` lists everything that forces escalation to the user. */
export function planForm(fields: FormField[], p: CandidateProfile) {
  const plan = fields.map((f) => ({ field: f, resolution: resolveField(f, p) }));
  const blocking = plan.filter((x) => x.resolution.kind === "needsUser").map((x) => (x.resolution as { reason: string }).reason);
  return { plan, blocking, canSubmit: blocking.length === 0 };
}
