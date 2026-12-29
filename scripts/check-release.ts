import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Prereleases are rejected too: `npm publish` would give them the `latest` dist-tag.
const RELEASE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export interface Release {
  readonly tag: string;
  readonly version: string;
  readonly onMain: boolean;
}

export function checkRelease({ tag, version, onMain }: Release): string[] {
  const problems: string[] = [];
  // JSON.stringify keeps an odd value on one line of the log.
  if (tag !== `v${version}`) {
    problems.push(
      `tag ${JSON.stringify(tag)} differs from package version ${JSON.stringify(version)}: expected ${JSON.stringify(`v${version}`)}`,
    );
  }
  if (!RELEASE_VERSION.test(version)) {
    problems.push(
      `package version ${JSON.stringify(version)} is not x.y.z: prereleases and build metadata are not published`,
    );
  }
  if (!onMain) {
    problems.push("the tagged commit is not on origin/main");
  }
  return problems;
}

const REPOSITORY = fileURLToPath(new URL("..", import.meta.url));

function git(args: string[]): { status: number | null; stdout: string; failure: string } {
  const result = spawnSync("git", args, { cwd: REPOSITORY, encoding: "utf8" });
  if (result.error !== undefined) {
    throw result.error;
  }
  return {
    status: result.status,
    stdout: result.stdout.trim(),
    failure: `git ${args.join(" ")} failed with status ${String(result.status)}: ${result.stderr.trim()}`,
  };
}

function isOnMain(tag: string): boolean {
  // `^{commit}` peels an annotated tag to the commit it points at.
  const commit = git(["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]);
  if (commit.status !== 0) {
    throw new Error(commit.failure);
  }
  const ancestry = git(["merge-base", "--is-ancestor", commit.stdout, "origin/main"]);
  if (ancestry.status !== 0 && ancestry.status !== 1) {
    throw new Error(ancestry.failure);
  }
  return ancestry.status === 0;
}

function readVersion(): string {
  const manifest: unknown = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("version" in manifest) ||
    typeof manifest.version !== "string"
  ) {
    throw new Error("package.json has no string version");
  }
  return manifest.version;
}

// The prefix keeps any line from being read as a GitHub workflow command (`::`).
function report(message: string): void {
  for (const line of message.split(/[\r\n]+/)) {
    console.error(`release check: ${line}`);
  }
}

function main(): void {
  const tag = process.argv[2] ?? process.env["GITHUB_REF_NAME"];
  if (tag === undefined || tag === "") {
    report("no tag: set GITHUB_REF_NAME or pass it as an argument");
    process.exitCode = 1;
    return;
  }
  try {
    const problems = checkRelease({ tag, version: readVersion(), onMain: isOnMain(tag) });
    for (const problem of problems) {
      report(problem);
    }
    if (problems.length > 0) {
      process.exitCode = 1;
    }
  } catch (error: unknown) {
    report(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  main();
}
