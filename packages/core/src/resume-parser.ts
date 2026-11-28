import type { EducationEntry, ExperienceEntry, ParsedResume } from "./types.ts";
import { extractSkills } from "./skills.ts";
import { extractKeywords } from "./text.ts";

/**
 * Deterministic, dependency-free resume parser.
 *
 * In production the worker first asks an LLM (Claude) for structured JSON using the
 * schema in `LLM_RESUME_SCHEMA`, validates it, and *merges* it with this heuristic
 * output. The heuristic path guarantees we always have a result (LLM outage, cost caps,
 * tests) and gives an independent check against hallucinated skills: skills the LLM
 * claims that never appear in the source text are dropped.
 */

const SECTION_ALIASES: Record<string, string[]> = {
  summary: ["summary", "profile", "objective", "about me", "professional summary"],
  experience: ["experience", "work experience", "professional experience", "employment history", "work history"],
  education: ["education", "academic background", "qualifications"],
  skills: ["skills", "technical skills", "core competencies", "technologies", "tech stack"],
  certifications: ["certifications", "certificates", "licenses", "licenses & certifications"],
  projects: ["projects", "personal projects", "selected projects"],
};

const TITLE_WORDS =
  /\b(engineer|developer|manager|scientist|analyst|designer|architect|lead|director|consultant|intern|administrator|specialist|officer|head|vp|president)\b/i;

const DEGREE_RE = /\b(b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|bachelor'?s?|m\.?\s?tech|m\.?\s?sc|master'?s?|mba|ph\.?\s?d|doctorate|associate'?s?|diploma|b\.?a\.?|m\.?a\.?|b\.?s\.?|m\.?s\.?)\b/i;

function detectSection(line: string): string | undefined {
  const l = line.trim().toLowerCase().replace(/[:\-–—_*#]+$/g, "").replace(/^[#*\s]+/, "").trim();
  if (l.length === 0 || l.length > 40) return undefined;
  for (const [section, aliases] of Object.entries(SECTION_ALIASES)) {
    if (aliases.includes(l)) return section;
  }
  return undefined;
}

function splitSections(text: string): Record<string, string[]> {
  const sections: Record<string, string[]> = { header: [] };
  let current = "header";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const s = detectSection(line);
    if (s) {
      current = s;
      sections[current] ??= [];
      continue;
    }
    (sections[current] ??= []).push(line);
  }
  return sections;
}

const YEAR_RANGE_RE =
  /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?((?:19|20)\d{2})\s*(?:-|–|—|to)\s*((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?((?:19|20)\d{2}|present|current|now)/i;

function parseExperience(lines: string[], currentYear: number): ExperienceEntry[] {
  const entries: ExperienceEntry[] = [];
  let cur: ExperienceEntry | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const isBullet = /^[-•*▪◦·]\s+/.test(line);
    const range = line.match(YEAR_RANGE_RE);
    if (!isBullet && (range || TITLE_WORDS.test(line)) && line.length < 140) {
      // A header line: "Senior Engineer, Acme Corp | 2019 – Present"
      const headerText = line.replace(YEAR_RANGE_RE, "").replace(/[|,·•–—-]+\s*$/, "").trim();
      const [titlePart, companyPart] = headerText.split(/\s+(?:at|@)\s+|\s*[|,·]\s*|\s+[–—-]\s+/);
      if (cur && !range && cur.bullets.length === 0 && !cur.company) {
        // Second header line often holds the company.
        cur.company = headerText;
        continue;
      }
      cur = {
        title: (titlePart ?? headerText).trim(),
        company: companyPart?.trim() || undefined,
        startYear: range ? Number(range[2]) : undefined,
        endYear: range ? (/^\d{4}$/.test(range[4]) ? Number(range[4]) : null) : undefined,
        bullets: [],
      };
      entries.push(cur);
    } else if (cur) {
      cur.bullets.push(line.replace(/^[-•*▪◦·]\s+/, ""));
    }
  }
  return entries.map((e) =>
    e.endYear === null && e.startYear && e.startYear > currentYear ? { ...e, endYear: e.startYear } : e,
  );
}

function parseEducation(lines: string[]): EducationEntry[] {
  const out: EducationEntry[] = [];
  for (const raw of lines) {
    const line = raw.trim().replace(/^[-•*]\s+/, "");
    if (!line) continue;
    const degree = line.match(DEGREE_RE)?.[0];
    const year = line.match(/\b(19|20)\d{2}\b/g)?.map(Number).pop();
    const institution = line
      .split(/[|,]/)
      .map((s) => s.trim())
      .find((s) => /universit|college|institute|school|iit|nit|academy/i.test(s));
    if (degree || institution) {
      const fieldMatch = line.match(/\b(?:in|of)\s+([A-Z][A-Za-z &]+?)(?:[,|(]|\s+\d|$)/);
      out.push({ institution: institution ?? line, degree, field: fieldMatch?.[1]?.trim(), year });
    }
  }
  return out;
}

/** Sum of non-overlapping employment intervals, in years. */
export function totalYears(entries: ExperienceEntry[], currentYear: number): number {
  const spans = entries
    .filter((e) => e.startYear)
    .map((e) => [e.startYear!, e.endYear ?? currentYear] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [s, e] = [Number.NaN, Number.NaN];
  for (const [a, b] of spans) {
    if (Number.isNaN(s)) [s, e] = [a, b];
    else if (a <= e) e = Math.max(e, b);
    else {
      total += e - s;
      [s, e] = [a, b];
    }
  }
  if (!Number.isNaN(s)) total += e - s;
  return Math.max(0, total);
}

export function parseResumeText(text: string, now: Date = new Date()): ParsedResume {
  const currentYear = now.getUTCFullYear();
  const sections = splitSections(text);
  const header = (sections.header ?? []).filter((l) => l.trim());

  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
  const phone = text.match(/(\+?\d[\d\s().-]{8,}\d)/)?.[0]?.trim();
  const links = [...new Set(text.match(/\b(?:https?:\/\/|www\.)\S+|\b(?:linkedin\.com|github\.com)\/\S+/gi) ?? [])];
  const name = header.find((l) => !l.includes("@") && !/\d{3}/.test(l) && l.trim().split(/\s+/).length <= 5)?.trim();

  const experience = parseExperience(sections.experience ?? [], currentYear);
  const education = parseEducation(sections.education ?? []);
  const certifications = (sections.certifications ?? [])
    .map((l) => l.trim().replace(/^[-•*]\s+/, ""))
    .filter(Boolean);

  const skills = extractSkills(text);
  const jobTitles = [...new Set(experience.map((e) => e.title).filter((t) => TITLE_WORDS.test(t)))];

  return {
    name,
    email,
    phone,
    links,
    summary: (sections.summary ?? []).join(" ").trim() || undefined,
    skills,
    experience,
    education,
    certifications,
    jobTitles,
    keywords: extractKeywords(text, 40),
    totalYearsExperience: totalYears(experience, currentYear),
    sectionsFound: Object.keys(sections).filter((s) => s !== "header" && (sections[s]?.some((l) => l.trim()) ?? false)),
  };
}

/** JSON schema given to the LLM for structured extraction (tool-use / structured output). */
export const LLM_RESUME_SCHEMA = {
  type: "object",
  required: ["skills", "experience", "education", "certifications", "jobTitles"],
  properties: {
    name: { type: "string" },
    email: { type: "string" },
    phone: { type: "string" },
    summary: { type: "string" },
    skills: { type: "array", items: { type: "string" } },
    jobTitles: { type: "array", items: { type: "string" } },
    certifications: { type: "array", items: { type: "string" } },
    experience: {
      type: "array",
      items: {
        type: "object",
        required: ["title", "bullets"],
        properties: {
          title: { type: "string" },
          company: { type: "string" },
          startYear: { type: "integer" },
          endYear: { type: ["integer", "null"] },
          bullets: { type: "array", items: { type: "string" } },
        },
      },
    },
    education: {
      type: "array",
      items: {
        type: "object",
        required: ["institution"],
        properties: {
          institution: { type: "string" },
          degree: { type: "string" },
          field: { type: "string" },
          year: { type: "integer" },
        },
      },
    },
  },
} as const;

/**
 * Merge LLM output with the heuristic parse. LLM wins on structure; skills are
 * grounded — an LLM skill is kept only if it also appears in the source text.
 */
export function mergeParsed(heuristic: ParsedResume, llm: Partial<ParsedResume>, sourceText: string): ParsedResume {
  const grounded = extractSkills([sourceText, ...(llm.skills ?? [])].join("\n")).filter((s) =>
    extractSkills(sourceText).includes(s),
  );
  const experience = llm.experience?.length ? llm.experience : heuristic.experience;
  const now = new Date().getUTCFullYear();
  return {
    ...heuristic,
    ...Object.fromEntries(Object.entries(llm).filter(([, v]) => v !== undefined && v !== "")),
    skills: [...new Set([...heuristic.skills, ...grounded])].sort(),
    experience,
    education: llm.education?.length ? llm.education : heuristic.education,
    certifications: llm.certifications?.length ? llm.certifications : heuristic.certifications,
    jobTitles: llm.jobTitles?.length ? llm.jobTitles : heuristic.jobTitles,
    keywords: heuristic.keywords,
    totalYearsExperience: totalYears(experience, now),
    links: heuristic.links,
    sectionsFound: heuristic.sectionsFound,
  };
}
