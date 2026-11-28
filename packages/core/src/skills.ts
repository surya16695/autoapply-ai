import { normalize } from "./text.ts";

/**
 * Starter skill taxonomy: canonical id -> aliases. In production this is a DB table
 * (seeded from ESCO / O*NET / Lightcast open skills) and cached in Redis.
 */
export const SKILL_TAXONOMY: Record<string, string[]> = {
  javascript: ["javascript", "js", "ecmascript", "es6"],
  typescript: ["typescript", "ts"],
  react: ["react", "react.js", "reactjs"],
  nextjs: ["next.js", "nextjs", "next js"],
  nodejs: ["node.js", "nodejs", "node"],
  nestjs: ["nestjs", "nest.js"],
  python: ["python", "python3"],
  fastapi: ["fastapi"],
  django: ["django"],
  java: ["java"],
  spring: ["spring", "spring boot", "springboot"],
  go: ["golang", "go lang"],
  rust: ["rust"],
  csharp: ["c#", "csharp", ".net", "dotnet"],
  sql: ["sql", "t-sql", "pl/sql"],
  postgresql: ["postgresql", "postgres", "psql"],
  mysql: ["mysql"],
  mongodb: ["mongodb", "mongo"],
  redis: ["redis"],
  elasticsearch: ["elasticsearch", "elastic search", "opensearch"],
  kafka: ["kafka", "apache kafka"],
  graphql: ["graphql"],
  rest: ["rest", "restful", "rest api", "rest apis"],
  aws: ["aws", "amazon web services"],
  gcp: ["gcp", "google cloud"],
  azure: ["azure", "microsoft azure"],
  docker: ["docker", "containers"],
  kubernetes: ["kubernetes", "k8s"],
  terraform: ["terraform"],
  cicd: ["ci/cd", "cicd", "github actions", "jenkins", "gitlab ci"],
  linux: ["linux", "unix"],
  git: ["git"],
  tailwind: ["tailwind", "tailwindcss", "tailwind css"],
  html: ["html", "html5"],
  css: ["css", "css3", "sass", "scss"],
  machine_learning: ["machine learning", "ml"],
  deep_learning: ["deep learning", "neural networks"],
  nlp: ["nlp", "natural language processing"],
  llm: ["llm", "llms", "large language models", "generative ai", "genai"],
  pytorch: ["pytorch", "torch"],
  tensorflow: ["tensorflow", "keras"],
  pandas: ["pandas"],
  numpy: ["numpy"],
  scikit_learn: ["scikit-learn", "sklearn", "scikit learn"],
  statistics: ["statistics", "statistical analysis", "a/b testing"],
  data_visualization: ["data visualization", "tableau", "power bi", "looker"],
  spark: ["spark", "pyspark", "apache spark"],
  airflow: ["airflow", "apache airflow"],
  product_management: ["product management", "product strategy", "roadmapping", "roadmap"],
  agile: ["agile", "scrum", "kanban"],
  user_research: ["user research", "customer discovery", "user interviews"],
  analytics: ["analytics", "product analytics", "mixpanel", "amplitude"],
  figma: ["figma"],
  jira: ["jira"],
  system_design: ["system design", "distributed systems", "microservices"],
  testing: ["unit testing", "jest", "pytest", "tdd", "playwright", "cypress"],
  security: ["security", "owasp", "oauth", "iam"],
  communication: ["communication", "stakeholder management"],
  leadership: ["leadership", "mentoring", "people management"],
};

const ALIAS_INDEX: { alias: string; id: string; re: RegExp }[] = Object.entries(SKILL_TAXONOMY)
  .flatMap(([id, aliases]) => aliases.map((alias) => ({ alias, id })))
  .sort((a, b) => b.alias.length - a.alias.length)
  .map(({ alias, id }) => ({
    alias,
    id,
    re: new RegExp(`(^|[^a-z0-9+#])${alias.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?=$|[^a-z0-9+#])`),
  }));

/** Find canonical skills mentioned in free text. */
export function extractSkills(text: string): string[] {
  const t = ` ${normalize(text)} `;
  const found = new Set<string>();
  for (const { id, re } of ALIAS_INDEX) {
    // "go" and "node" are too ambiguous alone; require tech context for them.
    if (id === "go" && !/\bgolang\b|\bgo lang\b/.test(t)) continue;
    if (re.test(t)) found.add(id);
  }
  return [...found].sort();
}

export function canonicalSkill(raw: string): string | undefined {
  const n = normalize(raw);
  for (const { alias, id } of ALIAS_INDEX) if (alias === n) return id;
  return undefined;
}
