import type { JobPosting, SearchPreferences } from "../src/types.ts";

export const RESUME_TEXT = `Priya Sharma
priya.sharma@example.com | +91 98765 43210 | linkedin.com/in/priyasharma

Summary
Full stack engineer building scalable web platforms with TypeScript, React and Node.js.

Experience
Senior Software Engineer, Acme Corp | 2021 - Present
- Led migration of monolith to microservices on AWS and Kubernetes, cutting deploy time by 70%
- Built Next.js dashboard used by 40,000 customers
- Reduced p95 API latency from 900ms to 180ms using Redis caching
Software Engineer, Beta Labs | 2018 - 2021
- Developed REST APIs in Node.js and PostgreSQL serving 2M requests/day
- Implemented CI/CD with GitHub Actions and Docker
- Mentored 3 junior developers

Education
B.Tech in Computer Science, IIT Delhi, 2018

Skills
TypeScript, JavaScript, React, Next.js, Node.js, PostgreSQL, Redis, AWS, Docker, Kubernetes, GraphQL, Tailwind CSS, Jest

Certifications
AWS Certified Solutions Architect – Associate
`;

export const PREFS: SearchPreferences = {
  keywords: ["full stack", "typescript"],
  titles: ["Senior Full Stack Engineer", "Senior Software Engineer"],
  locations: ["Bengaluru", "Remote"],
  workModes: ["remote", "hybrid"],
  salaryMin: 3_000_000,
  experienceLevels: ["mid", "senior"],
  excludedCompanies: ["Evil Corp"],
};

export const GOOD_JOB: JobPosting = {
  id: "job-1",
  source: "greenhouse",
  externalId: "123",
  url: "https://boards.greenhouse.io/foo/jobs/123?gh_src=abc",
  title: "Senior Full Stack Engineer",
  company: "Foo Inc",
  location: "Remote - India",
  workMode: "remote",
  salaryMin: 3_500_000,
  salaryMax: 5_000_000,
  description:
    "We are hiring a senior full stack engineer. You will build product features with TypeScript, React, Next.js and Node.js, own PostgreSQL schemas, and deploy on AWS with Docker and Kubernetes. Experience with GraphQL and Redis is a plus. 5+ years experience.",
};

export const BAD_JOB: JobPosting = {
  id: "job-2",
  source: "lever",
  externalId: "abc",
  url: "https://jobs.lever.co/bar/abc",
  title: "Staff Data Scientist",
  company: "Bar",
  location: "Berlin",
  workMode: "onsite",
  description: "Own ML models with Python, PyTorch, Spark and Airflow. Strong statistics and A/B testing.",
};
