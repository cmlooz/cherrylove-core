import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../vitest.config.ts";

const WORKFLOWS = new URL("../.github/workflows/", import.meta.url);
const PINNED_USES = /^\s*(?:- )?uses: [^\s@#]+@[0-9a-f]{40}(?:\s+#.*)?$/;
const JOB_HEADER = /^ {2}([A-Za-z_][\w-]*):$/;
const INLINE_NEEDS = /^ {4}needs: \[([\w-]+(?:, [\w-]+)*)\]$/;

function workflowLines(file: string): string[] {
  return readFileSync(new URL(file, WORKFLOWS), "utf8").split(/\r?\n/);
}

function isContent(line: string): boolean {
  const trimmed = line.trim();
  return trimmed !== "" && !trimmed.startsWith("#");
}

// No YAML parser is an approved dependency, so anything but the expected layout throws.
function readJobs(lines: string[]): Map<string, string[]> {
  const start = lines.indexOf("jobs:");
  if (start === -1) {
    throw new Error("no `jobs:` line");
  }
  const jobs = new Map<string, string[]>();
  let body: string[] | undefined;
  for (const line of lines.slice(start + 1).filter(isContent)) {
    const name = JOB_HEADER.exec(line)?.[1];
    if (name !== undefined) {
      body = [];
      jobs.set(name, body);
    } else if (body !== undefined && line.startsWith("    ")) {
      body.push(line);
    } else {
      throw new Error(`unexpected line under jobs: ${line}`);
    }
  }
  return jobs;
}

function readNeeds(body: string[]): string[] {
  const declarations = body.filter((line) => line.startsWith("    needs:"));
  const list = INLINE_NEEDS.exec(declarations[0] ?? "")?.[1];
  if (declarations.length !== 1 || list === undefined) {
    throw new Error("expected exactly one `needs: [a, b]` line");
  }
  return list.split(", ");
}

describe("pipeline", () => {
  it("REQ-N-QA-03 coverage thresholds are configured as ADR-014 §7 requires", () => {
    const coverage: unknown = config.test?.coverage;

    expect(coverage).toHaveProperty("include", ["src/**/*.ts"]);
    expect(coverage).toHaveProperty("thresholds", {
      lines: 80,
      "src/sync/**": { lines: 90 },
      "src/api-client/**": { lines: 90 },
    });
  });

  it("REQ-N-QA-04 every workflow action is pinned by a full commit SHA", () => {
    const uses = readdirSync(WORKFLOWS)
      .filter((file) => /\.ya?ml$/.test(file))
      .flatMap((file) =>
        workflowLines(file)
          .filter((line) => isContent(line) && /\buses:/.test(line))
          .map((line) => ({ file, line })),
      );

    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter(({ line }) => !PINNED_USES.test(line))).toEqual([]);
  });

  it("REQ-N-QA-04 the closing ci job needs every other job", () => {
    const jobs = readJobs(workflowLines("ci.yml"));
    const closing = jobs.get("ci");
    if (closing === undefined) {
      throw new Error("ci.yml has no `ci` job");
    }
    const others = [...jobs.keys()].filter((name) => name !== "ci");

    expect(others.length).toBeGreaterThan(0);
    expect(readNeeds(closing).sort()).toEqual(others.sort());
  });
});
