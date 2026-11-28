import type { ExperienceLevel, JobPosting, MatchResult, ParsedResume, SearchPreferences } from "./types.ts";
import { cosine, type SimilarityCalibration } from "./embeddings.ts";
import { extractSkills } from "./skills.ts";
import { clamp01, jaccard, normalize, tokenize } from "./text.ts";

/**
 * Hybrid job-matching score (0..100).
 *
 *   score = 100 * Σ w_i * s_i        (hard filters can zero it out)
 *
 *   s_semantic   cosine(resumeVec, jobVec), rescaled from the embedder's [floor, ceil] to [0, 1]
 *   s_skills     weighted coverage of the job's required skills by the candidate
 *   s_title      token overlap between job title and candidate titles / target titles
 *   s_location   1 if work mode + location fit preferences, partial otherwise
 *   s_salary     overlap of salary ranges (neutral 0.7 when unknown)
 *   s_experience distance between candidate seniority and job level
 *
 * Weights are configurable per user/experiment; defaults were chosen so that skills +
 * semantics dominate (≈65%) and logistics (location, salary) act as tie-breakers.
 */
export const DEFAULT_WEIGHTS = {
  semantic: 0.35,
  skills: 0.3,
  title: 0.15,
  location: 0.08,
  salary: 0.05,
  experience: 0.07,
};
export type MatchWeights = typeof DEFAULT_WEIGHTS;

const LEVEL_ORDER: ExperienceLevel[] = ["intern", "entry", "mid", "senior", "lead", "executive"];

export function inferLevelFromYears(years: number): ExperienceLevel {
  if (years < 1) return "entry";
  if (years < 3) return "entry";
  if (years < 6) return "mid";
  if (years < 10) return "senior";
  return "lead";
}

export function inferJobLevel(title: string, description = ""): ExperienceLevel | undefined {
  const t = normalize(title);
  if (/\bintern(ship)?\b/.test(t)) return "intern";
  if (/\b(vp|vice president|director|head of|chief|cto|cpo)\b/.test(t)) return "executive";
  if (/\b(principal|staff|lead|manager)\b/.test(t)) return "lead";
  if (/\b(senior|sr)\b/.test(t)) return "senior";
  if (/\b(junior|jr|graduate|entry)\b/.test(t)) return "entry";
  const yrs = description.match(/(\d{1,2})\+?\s*(?:-\s*\d+\s*)?years?/i);
  if (yrs) return inferLevelFromYears(Number(yrs[1]));
  return undefined;
}

function semanticScore(sim: number, cal: SimilarityCalibration): number {
  return clamp01((sim - cal.floor) / (cal.ceil - cal.floor));
}

function titleScore(jobTitle: string, candidateTitles: string[], targetTitles: string[]): number {
  const jt = tokenize(jobTitle);
  const best = (titles: string[]) => titles.reduce((m, t) => Math.max(m, jaccard(jt, tokenize(t))), 0);
  // Target titles (what the user wants) count fully; past titles slightly less.
  return clamp01(Math.max(best(targetTitles), 0.85 * best(candidateTitles)) * 1.4);
}

function locationScore(job: JobPosting, prefs: SearchPreferences): { score: number; fail?: string } {
  const modes = prefs.workModes;
  if (job.workMode && modes.length && !modes.includes(job.workMode)) {
    return { score: 0, fail: `work mode ${job.workMode} not in preferences` };
  }
  if (job.workMode === "remote") return { score: 1 };
  if (!prefs.locations.length || !job.location) return { score: 0.7 };
  const jl = normalize(job.location);
  const hit = prefs.locations.some((l) => jl.includes(normalize(l)) || normalize(l).includes(jl));
  return hit ? { score: 1 } : { score: 0, fail: `location ${job.location} not in preferences` };
}

function salaryScore(job: JobPosting, prefs: SearchPreferences): { score: number; fail?: string } {
  if (prefs.salaryMin == null || (job.salaryMax == null && job.salaryMin == null)) return { score: 0.7 };
  const jobMax = job.salaryMax ?? job.salaryMin!;
  if (jobMax < prefs.salaryMin * 0.9) return { score: 0, fail: `salary ${jobMax} below minimum ${prefs.salaryMin}` };
  return { score: jobMax >= prefs.salaryMin ? 1 : 0.5 };
}

function experienceScore(candidate: ExperienceLevel, job?: ExperienceLevel): number {
  if (!job) return 0.7;
  const d = LEVEL_ORDER.indexOf(job) - LEVEL_ORDER.indexOf(candidate);
  if (d === 0) return 1;
  if (d === -1) return 0.75; // slightly over-qualified
  if (d === 1) return 0.6; // stretch role
  return d < 0 ? 0.3 : 0.1;
}

export interface MatchInput {
  resume: ParsedResume;
  resumeVector: number[];
  job: JobPosting;
  jobVector: number[];
  prefs: SearchPreferences;
  weights?: MatchWeights;
  calibration?: SimilarityCalibration;
}

export function scoreMatch({ resume, resumeVector, job, jobVector, prefs, weights = DEFAULT_WEIGHTS, calibration = { floor: 0.15, ceil: 0.8 } }: MatchInput): MatchResult {
  const hardFilterFailures: string[] = [];

  if (prefs.excludedCompanies.some((c) => normalize(c) === normalize(job.company))) {
    hardFilterFailures.push(`company ${job.company} is excluded`);
  }

  const required = job.requiredSkills?.length ? job.requiredSkills : extractSkills(`${job.title}\n${job.description}`);
  const have = new Set(resume.skills);
  const matchedSkills = required.filter((s) => have.has(s));
  const missingSkills = required.filter((s) => !have.has(s));
  // Smoothed coverage: avoids 100% on jobs that list one skill.
  const skills = required.length === 0 ? 0.5 : (matchedSkills.length + 0.5) / (required.length + 1);

  const loc = locationScore(job, prefs);
  const sal = salaryScore(job, prefs);
  if (loc.fail) hardFilterFailures.push(loc.fail);
  if (sal.fail) hardFilterFailures.push(sal.fail);

  const candLevel = inferLevelFromYears(resume.totalYearsExperience);
  const jobLevel = job.experienceLevel ?? inferJobLevel(job.title, job.description);
  if (prefs.experienceLevels.length && jobLevel && !prefs.experienceLevels.includes(jobLevel)) {
    hardFilterFailures.push(`level ${jobLevel} not in preferences`);
  }

  const breakdown = {
    semantic: semanticScore(cosine(resumeVector, jobVector), calibration),
    skills: clamp01(skills),
    title: titleScore(job.title, resume.jobTitles, prefs.titles),
    location: loc.score,
    salary: sal.score,
    experience: experienceScore(candLevel, jobLevel),
  };

  const raw =
    weights.semantic * breakdown.semantic +
    weights.skills * breakdown.skills +
    weights.title * breakdown.title +
    weights.location * breakdown.location +
    weights.salary * breakdown.salary +
    weights.experience * breakdown.experience;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const score = Math.round((100 * raw) / total);

  return {
    jobId: job.id,
    score: hardFilterFailures.length ? 0 : score,
    breakdown,
    matchedSkills,
    missingSkills,
    hardFilterFailures,
    eligible: hardFilterFailures.length === 0,
  };
}

/** Skill-gap analysis aggregated across many matched jobs → "learn these next". */
export function skillGapReport(results: MatchResult[], top = 10): { skill: string; jobs: number; share: number }[] {
  const counts = new Map<string, number>();
  const pool = results.filter((r) => r.eligible);
  for (const r of pool) for (const s of r.missingSkills) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, top)
    .map(([skill, jobs]) => ({ skill, jobs, share: pool.length ? jobs / pool.length : 0 }));
}
