import { expect, it } from "vitest";
import {
  buildMatrix,
  citedIds,
  findViolations,
  parseCatalog,
  parseTestList,
  startsWithId,
  uncovered,
} from "../scripts/req-matrix.ts";

const catalog = new Set(["REQ-F-SYNC-05", "REQ-N-QA-06"]);
const listed = (name: string) => ({ name, file: "tests/sample.test.ts" });

it("REQ-N-QA-06 extracts IDs from nested describe/it titles", () => {
  const title = "REQ-N-QA-06 matrix > outbox > keeps order (REQ-F-SYNC-05)";
  expect(citedIds(title)).toEqual(["REQ-F-SYNC-05", "REQ-N-QA-06"]);
  expect(startsWithId(title)).toBe(true);
  expect(startsWithId("outer > REQ-N-QA-06 inner")).toBe(true);
  expect(findViolations(parseTestList([listed(title)]), catalog)).toEqual([]);
});

it("REQ-N-QA-06 rejects a title without a leading REQ", () => {
  expect(findViolations([listed("outer > works for REQ-N-QA-06")], catalog)).toEqual([
    "tests/sample.test.ts::outer > works for REQ-N-QA-06: no title starts with a REQ ID",
  ]);
});

it("REQ-N-QA-06 rejects an unknown or malformed ID", () => {
  // Built at run time so that this file's own titles stay valid.
  const unknown = ["REQ", "F", "NOPE", "01"].join("-");
  const malformed = ["REQ", "F", "SYNC", "5"].join("-");
  const problems = findViolations([listed(`REQ-N-QA-06 covers ${unknown} and ${malformed}`)], catalog);
  expect(problems).toHaveLength(2);
  expect(problems[0]).toContain(`unknown requirement ${unknown}`);
  expect(problems[1]).toContain(`malformed requirement ID ${malformed}`);
});

it("REQ-N-QA-06 fails on an empty test list or catalog", () => {
  expect(findViolations([], catalog)).toEqual(["the test list is empty"]);
  expect(findViolations([listed("REQ-N-QA-06 x")], new Set())).toEqual(["the catalog has no REQ IDs"]);
  expect(parseCatalog("no table here")).toEqual([]);
});

it("REQ-N-QA-06 reports REQs without tests and does not fail", () => {
  const rows = parseCatalog("| ID | Text |\n|----|----|\n| REQ-F-SYNC-05 | a |\n| REQ-N-QA-06 | b |\n");
  const tests = [listed("REQ-N-QA-06 x")];
  expect(findViolations(tests, new Set(rows))).toEqual([]);
  expect(uncovered(tests, new Set(rows))).toEqual(["REQ-F-SYNC-05"]);
  expect(buildMatrix(tests, new Set(rows))).toContain(
    "| REQ-F-SYNC-05 | — |\n| REQ-N-QA-06 | tests/sample.test.ts::REQ-N-QA-06 x |\n\n1 of 2 ",
  );
});
