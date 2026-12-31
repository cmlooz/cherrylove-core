// REQ -> tests matrix from test titles (REQ-N-QA-06, ADR-014).
//   node scripts/req-matrix.ts --list <vitest list JSON> --docs <cherryLove-docs folder> --output <matrix.md>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

export interface ListedTest {
  readonly name: string;
  readonly file: string;
}

const CATALOG_ROW = /^\|\s*(REQ-[FN]-[A-Z]+-\d{2})\s*\|/gm;
const MENTION = /\bREQ-[FN]-[A-Za-z0-9-]*[A-Za-z0-9]/g;
const EXACT_ID = /^REQ-[FN]-[A-Z]+-\d{2}$/;
const LEADING_ID = /^REQ-[FN]-[A-Z]+-\d{2}(?![\w-])/;
// `vitest list` joins the describe and it titles of a test with this.
const NESTING = " > ";

// A line break in a title would let the rest of it start a log line, where `::` is a CI command.
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

export function citedIds(title: string): string[] {
  return [...new Set(title.match(MENTION))].sort();
}

export function startsWithId(title: string): boolean {
  return title.split(NESTING).some((segment) => LEADING_ID.test(segment));
}

export function parseCatalog(markdown: string): string[] {
  return Array.from(markdown.matchAll(CATALOG_ROW), (row) => row[1]).filter((id) => id !== undefined);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseTestList(data: unknown): ListedTest[] {
  if (!Array.isArray(data)) {
    throw new Error("the test list is not a JSON array");
  }
  return data.map((entry: unknown, index) => {
    const name = isRecord(entry) ? entry["name"] : undefined;
    const file = isRecord(entry) ? entry["file"] : undefined;
    if (typeof name !== "string" || typeof file !== "string") {
      throw new Error(`test list entry ${String(index)} lacks a string "name" and "file"`);
    }
    return { name: oneLine(name), file };
  });
}

const testId = (test: ListedTest): string => `${test.file}::${test.name}`;

export function findViolations(tests: readonly ListedTest[], catalog: ReadonlySet<string>): string[] {
  if (catalog.size === 0) {
    return ["the catalog has no REQ IDs"];
  }
  if (tests.length === 0) {
    return ["the test list is empty"];
  }
  const problems: string[] = [];
  for (const test of [...tests].sort((a, b) => (testId(a) < testId(b) ? -1 : 1))) {
    if (!startsWithId(test.name)) {
      problems.push(`${testId(test)}: no title starts with a REQ ID`);
    }
    for (const id of citedIds(test.name)) {
      if (!EXACT_ID.test(id)) {
        problems.push(`${testId(test)}: malformed requirement ID ${id}`);
      } else if (!catalog.has(id)) {
        problems.push(`${testId(test)}: unknown requirement ${id}`);
      }
    }
  }
  return problems;
}

export function uncovered(tests: readonly ListedTest[], catalog: ReadonlySet<string>): string[] {
  const cited = new Set(tests.flatMap((test) => citedIds(test.name)));
  return [...catalog].filter((id) => !cited.has(id)).sort();
}

export function buildMatrix(tests: readonly ListedTest[], catalog: ReadonlySet<string>): string {
  const byReq = new Map<string, Set<string>>();
  for (const test of tests) {
    for (const id of citedIds(test.name)) {
      const cell = testId(test).replaceAll("|", "\\|");
      byReq.set(id, (byReq.get(id) ?? new Set<string>()).add(cell));
    }
  }
  const lines = ["# REQ → tests matrix", "", "| REQ | Tests |", "|-----|-------|"];
  for (const id of [...new Set([...catalog, ...byReq.keys()])].sort()) {
    const cells = [...(byReq.get(id) ?? [])].sort();
    lines.push(`| ${id} | ${cells.length > 0 ? cells.join("<br>") : "—"} |`);
  }
  const covered = catalog.size - uncovered(tests, catalog).length;
  lines.push("", `${String(covered)} of ${String(catalog.size)} catalog requirements have at least one test.`);
  return `${lines.join("\n")}\n`;
}

function readText(path: string): string {
  if (!existsSync(path)) {
    throw new Error(`file not found: ${path}`);
  }
  return readFileSync(path, "utf8");
}

function main(): number {
  const { values } = parseArgs({
    options: { list: { type: "string" }, docs: { type: "string" }, output: { type: "string" } },
  });
  const { list, docs, output } = values;
  if (list === undefined || docs === undefined || output === undefined) {
    throw new Error("usage: req-matrix --list <file> --docs <folder> --output <file>");
  }
  const catalog = new Set(
    ["functional.md", "nfr.md"].flatMap((name) => parseCatalog(readText(join(docs, "02-requirements", name)))),
  );
  const root = resolve(import.meta.dirname, "..");
  const tests = parseTestList(JSON.parse(readText(list))).map(({ name, file }) => ({
    name,
    file: relative(root, file).replaceAll("\\", "/"),
  }));

  writeFileSync(output, buildMatrix(tests, catalog), "utf8");
  const problems = findViolations(tests, catalog);
  for (const problem of problems) {
    console.error(`req-matrix: ${problem}`);
  }
  console.log(`req-matrix: ${String(uncovered(tests, catalog).length)} catalog requirements have no test`);
  return problems.length > 0 ? 1 : 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.filename) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`req-matrix: ${oneLine(error instanceof Error ? error.message : String(error))}`);
    process.exitCode = 1;
  }
}
