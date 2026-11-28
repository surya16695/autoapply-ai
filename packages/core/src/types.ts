// Shared domain types for AutoApply AI. Pure data — no runtime deps.

export type WorkMode = "remote" | "hybrid" | "onsite";
export type ExperienceLevel = "intern" | "entry" | "mid" | "senior" | "lead" | "executive";

export interface ExperienceEntry {
  title: string;
  company?: string;
  startYear?: number;
  endYear?: number | null; // null = present
  bullets: string[];
}

export interface EducationEntry {
  institution: string;
  degree?: string;
  field?: string;
  year?: number;
}

export interface ParsedResume {
  name?: string;
  email?: string;
  phone?: string;
  links: string[];
  summary?: string;
  skills: string[]; // canonical skill ids, lowercase
  experience: ExperienceEntry[];
  education: EducationEntry[];
  certifications: string[];
  jobTitles: string[];
  keywords: string[];
  totalYearsExperience: number;
  sectionsFound: string[];
}

export interface JobPosting {
  id: string;
  source: string; // connector id, e.g. "greenhouse"
  externalId: string;
  url: string;
  title: string;
  company: string;
  location?: string;
  workMode?: WorkMode;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
  experienceLevel?: ExperienceLevel;
  description: string;
  requiredSkills?: string[];
  postedAt?: string;
}

export interface SearchPreferences {
  keywords: string[];
  titles: string[];
  locations: string[];
  workModes: WorkMode[];
  salaryMin?: number;
  salaryMax?: number;
  experienceLevels: ExperienceLevel[];
  excludedCompanies: string[];
}

export interface MatchBreakdown {
  semantic: number; // 0..1
  skills: number;
  title: number;
  location: number;
  salary: number;
  experience: number;
}

export interface MatchResult {
  jobId: string;
  score: number; // 0..100
  breakdown: MatchBreakdown;
  matchedSkills: string[];
  missingSkills: string[];
  hardFilterFailures: string[];
  eligible: boolean;
}

export interface AtsReport {
  score: number; // 0..100
  checks: { id: string; label: string; passed: boolean; weight: number; detail?: string }[];
  missingKeywords: string[];
  suggestions: string[];
}
