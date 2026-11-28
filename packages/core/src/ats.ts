import type { AtsReport, ParsedResume } from "./types.ts";
import { extractSkills, SKILL_TAXONOMY } from "./skills.ts";

/**
 * Rule-based ATS-readiness score. Mirrors what commodity ATS parsers (Workday,
 * Greenhouse, Lever, Taleo) need to extract a profile reliably, plus keyword coverage
 * against target roles. Deterministic so users can see *why* the score moved.
 */
export function scoreAts(resume: ParsedResume, rawText: string, targetJobText = ""): AtsReport {
  const words = rawText.split(/\s+/).filter(Boolean).length;
  const bullets = resume.experience.flatMap((e) => e.bullets);
  const quantified = bullets.filter((b) => /\d/.test(b)).length;
  const actionVerb = /^(led|built|designed|developed|implemented|launched|reduced|increased|improved|owned|shipped|created|migrated|automated|scaled|delivered|managed|architected|optimized)\b/i;
  const strongBullets = bullets.filter((b) => actionVerb.test(b)).length;

  const targetSkills = targetJobText ? extractSkills(targetJobText) : [];
  const missing = targetSkills.filter((s) => !resume.skills.includes(s));
  const coverage = targetSkills.length ? 1 - missing.length / targetSkills.length : resume.skills.length >= 8 ? 1 : resume.skills.length / 8;

  const checks: AtsReport["checks"] = [
    { id: "contact", label: "Email and phone present", passed: !!resume.email && !!resume.phone, weight: 10 },
    { id: "sections", label: "Standard section headings (Experience, Education, Skills)", passed: ["experience", "education", "skills"].every((s) => resume.sectionsFound.includes(s)), weight: 15, detail: `found: ${resume.sectionsFound.join(", ") || "none"}` },
    { id: "dates", label: "Every role has dates", passed: resume.experience.length > 0 && resume.experience.every((e) => e.startYear), weight: 10 },
    { id: "length", label: "Length 350–1100 words", passed: words >= 350 && words <= 1100, weight: 8, detail: `${words} words` },
    { id: "quantified", label: "At least 40% of bullets quantified", passed: bullets.length > 0 && quantified / bullets.length >= 0.4, weight: 12, detail: `${quantified}/${bullets.length}` },
    { id: "verbs", label: "Bullets start with action verbs", passed: bullets.length > 0 && strongBullets / bullets.length >= 0.5, weight: 8, detail: `${strongBullets}/${bullets.length}` },
    { id: "no_tables", label: "No tables, columns or graphics characters", passed: !/[│┃┆┇┊┋║╎╏]|\t{2,}/.test(rawText), weight: 7 },
    { id: "skills_count", label: "At least 8 recognisable skills", passed: resume.skills.length >= 8, weight: 10, detail: `${resume.skills.length} skills` },
    { id: "keywords", label: "Covers ≥ 70% of target-role keywords", passed: coverage >= 0.7, weight: 20, detail: `${Math.round(coverage * 100)}%` },
  ];

  const total = checks.reduce((s, c) => s + c.weight, 0);
  // Keyword check is scored proportionally instead of pass/fail.
  const earned = checks.reduce((s, c) => s + (c.id === "keywords" ? c.weight * coverage : c.passed ? c.weight : 0), 0);

  const suggestions: string[] = [];
  for (const c of checks) {
    if (c.passed) continue;
    switch (c.id) {
      case "contact": suggestions.push("Add a professional email and phone number at the top."); break;
      case "sections": suggestions.push("Use plain headings: Summary, Experience, Education, Skills, Certifications."); break;
      case "dates": suggestions.push("Add start and end years to every role (e.g. 2021 – Present)."); break;
      case "length": suggestions.push("Aim for one to two pages (≈350–1100 words)."); break;
      case "quantified": suggestions.push("Quantify impact: %, ₹/$, users, latency, time saved."); break;
      case "verbs": suggestions.push("Start bullets with strong verbs: Led, Built, Reduced, Launched."); break;
      case "no_tables": suggestions.push("Remove tables, columns and text boxes; ATS parsers read them out of order."); break;
      case "skills_count": suggestions.push("Add a dedicated Skills section listing tools and technologies you actually use."); break;
      case "keywords": suggestions.push(`Work these target keywords in where truthful: ${missing.slice(0, 8).join(", ")}.`); break;
    }
  }

  return { score: Math.round((100 * earned) / total), checks, missingKeywords: missing, suggestions };
}

/** Human-readable label for a canonical skill id. */
export function skillLabel(id: string): string {
  return SKILL_TAXONOMY[id]?.[0]?.replace(/\b[a-z]/g, (c) => c.toUpperCase()) ?? id;
}

/**
 * Render an ATS-friendly plain resume (single column, standard headings, no tables).
 * The LLM rewrite step (see apps/worker/src/jobs/optimize-resume.ts) improves bullet
 * wording, but must never invent employers, dates, degrees or skills — enforced by
 * re-parsing its output and diffing against the original facts.
 */
export function renderAtsResume(r: ParsedResume, improvedBullets?: Map<string, string[]>): string {
  const lines: string[] = [];
  if (r.name) lines.push(r.name.toUpperCase());
  lines.push([r.email, r.phone, ...r.links].filter(Boolean).join(" | "));
  if (r.summary) lines.push("", "SUMMARY", r.summary);
  if (r.skills.length) lines.push("", "SKILLS", r.skills.map(skillLabel).join(", "));
  if (r.experience.length) {
    lines.push("", "EXPERIENCE");
    for (const e of r.experience) {
      const dates = e.startYear ? `${e.startYear} – ${e.endYear ?? "Present"}` : "";
      lines.push(`${e.title}${e.company ? `, ${e.company}` : ""}${dates ? ` | ${dates}` : ""}`);
      const bullets = improvedBullets?.get(`${e.title}|${e.company ?? ""}`) ?? e.bullets;
      for (const b of bullets) lines.push(`- ${b}`);
    }
  }
  if (r.education.length) {
    lines.push("", "EDUCATION");
    for (const ed of r.education) lines.push([ed.degree, ed.field, ed.institution, ed.year].filter(Boolean).join(", "));
  }
  if (r.certifications.length) lines.push("", "CERTIFICATIONS", ...r.certifications.map((c) => `- ${c}`));
  return lines.join("\n").trim() + "\n";
}
