// Commit and PR traceability check (REQ-N-QA-06, DEC-023, ADR-015 §1), ported from cherrylove-api.
// Dependabot cannot cite IDs or fill the template, so its update PRs are traced to ADR-015 instead.
//
//   node scripts/check-commits.ts            checks origin/main..HEAD
//
// CI sets BASE_SHA, HEAD_SHA, PR_BODY and PR_AUTHOR.
import { execFileSync } from "node:child_process";

const TYPES = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "perf",
  "test",
  "build",
  "ci",
  "chore",
  "revert",
];
const SUBJECT = new RegExp(`^(?:${TYPES.join("|")})(?:\\([a-z0-9][a-z0-9-]*\\))?!?: \\S.{0,99}$`, "u");
const TRACE_ID = /\b(?:REQ-[FN]-[A-Z]+-\d{2}|DEC-\d{3}|ADR-\d{3})\b/;
// An unclosed comment hides the rest of the body on GitHub, so it is dropped as well.
const HTML_COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const TRACEABILITY_HEADING = /^## Traceability\b.*$/m;
const NEXT_SECTION = /^## /m;
// A leading "-" would be read by git as an option, and ".." would change the range.
const REVISION = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./~^-]*$/;

export const DEPENDABOT_LOGIN = "dependabot[bot]";
export const DEPENDABOT_EMAIL = "49699333+dependabot[bot]@users.noreply.github.com";

export interface Commit {
  sha: string;
  authorEmail: string;
  message: string;
}

export interface PullRequest {
  author: string;
  body: string;
}

export function checkSubject(subject: string): string | undefined {
  if (subject.startsWith("fixup!") || subject.startsWith("squash!")) {
    return "fixup/squash commit must be squashed before merge";
  }
  return SUBJECT.test(subject) ? undefined : "subject is not a Conventional Commit";
}

export function citesId(text: string): boolean {
  return TRACE_ID.test(text);
}

export function isDependencyUpdate(commit: Commit, prAuthor: string): boolean {
  return prAuthor === DEPENDABOT_LOGIN && commit.authorEmail === DEPENDABOT_EMAIL;
}

export function checkCommit(commit: Commit, prAuthor = ""): string[] {
  const short = commit.sha.slice(0, 7);
  const [subject = ""] = commit.message.split("\n", 1);
  const problems: string[] = [];
  const subjectProblem = checkSubject(subject);
  if (subjectProblem !== undefined) {
    problems.push(`${short}: ${subjectProblem}`);
  }
  if (!isDependencyUpdate(commit, prAuthor) && !citesId(commit.message)) {
    problems.push(`${short}: message cites no REQ/DEC/ADR ID`);
  }
  return problems;
}

export function checkPrBody(body: string): string[] {
  const visible = body.replace(HTML_COMMENT, "");
  const heading = TRACEABILITY_HEADING.exec(visible);
  if (heading === null) {
    return ["PR body: missing the '## Traceability' section of the template"];
  }
  // Only this section counts: the fixed text of the template cites IDs elsewhere.
  const rest = visible.slice(heading.index + heading[0].length);
  const [section = ""] = rest.split(NEXT_SECTION, 1);
  return citesId(section) ? [] : ["PR body: the traceability section cites no REQ/DEC/ADR ID"];
}

export function checkAll(commits: readonly Commit[], pullRequest?: PullRequest): string[] {
  const prAuthor = pullRequest?.author ?? "";
  const problems = commits.flatMap((commit) => checkCommit(commit, prAuthor));
  if (pullRequest === undefined) {
    return problems;
  }
  if (commits.length === 0) {
    problems.push("no commits in the pull request range");
  }
  const onlyDependabot =
    commits.length > 0 && commits.every((commit) => isDependencyUpdate(commit, prAuthor));
  return onlyDependabot ? problems : [...problems, ...checkPrBody(pullRequest.body)];
}

function parseLog(output: string): Commit[] {
  const fields = output.split("\0");
  const commits: Commit[] = [];
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const [sha = "", authorEmail = "", message = ""] = fields.slice(index, index + 3);
    commits.push({ sha, authorEmail, message: message.trim() });
  }
  return commits;
}

function readCommits(base: string, head: string): Commit[] {
  const output = execFileSync(
    "git",
    ["log", "--no-merges", "-z", "--format=%H%x00%ae%x00%B", "--end-of-options", `${base}..${head}`],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
  );
  return parseLog(output);
}

// Nothing printed here may carry untrusted text: the runner reads lines starting with "::" as commands.
function fail(problems: readonly string[]): void {
  for (const problem of problems) {
    console.error(`traceability: ${problem}`);
  }
  process.exitCode = 1;
}

function main(env: NodeJS.ProcessEnv): void {
  const base = env["BASE_SHA"] ?? "origin/main";
  const head = env["HEAD_SHA"] ?? "HEAD";
  if (!REVISION.test(base) || !REVISION.test(head)) {
    fail(["BASE_SHA or HEAD_SHA is not a valid revision"]);
    return;
  }
  const body = env["PR_BODY"];
  const author = env["PR_AUTHOR"];
  const pullRequest =
    body === undefined && author === undefined
      ? undefined
      : { author: author ?? "", body: body ?? "" };
  let commits: Commit[];
  try {
    commits = readCommits(base, head);
  } catch {
    fail(["git log failed: check that both revisions exist and the history is complete"]);
    return;
  }
  const problems = checkAll(commits, pullRequest);
  if (problems.length > 0) {
    fail(problems);
    return;
  }
  console.log(`traceability: ${String(commits.length)} commit(s) checked, no violations`);
}

if (import.meta.main) {
  main(process.env);
}
