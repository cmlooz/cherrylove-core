import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Commit,
  DEPENDABOT_EMAIL,
  DEPENDABOT_LOGIN,
  checkAll,
  checkCommit,
  checkPrBody,
} from "../scripts/check-commits.ts";

const SHA = "0123456789abcdef";
const HUMAN_EMAIL = "dev@example.com";
const BUMP = "build(deps): Bump actions/setup-node from 7.1.0 to 7.2.0";
const NO_ID = "0123456: message cites no REQ/DEC/ADR ID";
const NO_SECTION = "PR body: missing the '## Traceability' section of the template";
const NO_BODY_ID = "PR body: the traceability section cites no REQ/DEC/ADR ID";

function commit(message: string, authorEmail = HUMAN_EMAIL): Commit {
  return { sha: SHA, authorEmail, message };
}

describe("check-commits", () => {
  it("REQ-N-QA-06 rejects non-conventional subjects and PR bodies without a REQ/DEC/ADR ID", () => {
    for (const subject of ["Add client", "feature: add", "feat(Sync): add", "feat:add", "WIP"]) {
      expect(checkCommit(commit(`${subject}\n\nRefs: DEC-023`))).toEqual([
        "0123456: subject is not a Conventional Commit",
      ]);
    }
    expect(checkCommit(commit("fixup! feat: add\n\nDEC-023"))).toEqual([
      "0123456: fixup/squash commit must be squashed before merge",
    ]);
    expect(checkCommit(commit("chore: tidy\n\nRefs: REQ-SYNC-7, DEC-23"))).toEqual([NO_ID]);
    expect(checkPrBody("## Traceability\n\nNone.\n\n## Notes\n\nDEC-023")).toEqual([NO_BODY_ID]);
    expect(checkPrBody("## What and why\n\nDEC-023")).toEqual([NO_SECTION]);
    expect(checkPrBody("## Traceability\n\n<!-- REQ-N-QA-06 -->")).toEqual([NO_BODY_ID]);
  });

  it("REQ-N-QA-06 accepts a valid commit and PR body", () => {
    for (const id of ["REQ-N-QA-06", "REQ-F-CARD-07", "DEC-023", "ADR-015"]) {
      const valid = commit(`ci(github)!: check commits\n\nRefs: ${id}`);
      const body = `## Traceability (required)\r\n\r\n- Requirements: ${id}\r\n`;
      expect(checkAll([valid], { author: "someone", body })).toEqual([]);
    }
  });

  it("REQ-N-QA-06 rejects the unfilled PR template", () => {
    const template = readFileSync(
      new URL("../.github/pull_request_template.md", import.meta.url),
      "utf8",
    );
    expect(checkPrBody(template)).toEqual([NO_BODY_ID]);
  });

  it("REQ-N-QA-06 rejects an empty range only in a PR", () => {
    expect(checkAll([])).toEqual([]);
    expect(checkAll([], { author: "someone", body: "## Traceability\n\nDEC-023" })).toEqual([
      "no commits in the pull request range",
    ]);
  });

  it("REQ-N-QA-06 accepts a Dependabot commit on a Dependabot PR without IDs", () => {
    const bot = commit(BUMP, DEPENDABOT_EMAIL);
    expect(checkAll([bot], { author: DEPENDABOT_LOGIN, body: "Bumps setup-node." })).toEqual([]);
    expect(
      checkAll([commit("Bump things", DEPENDABOT_EMAIL)], { author: DEPENDABOT_LOGIN, body: "" }),
    ).toEqual(["0123456: subject is not a Conventional Commit"]);
  });

  it("REQ-N-QA-06 rejects when only the PR author is Dependabot", () => {
    expect(checkAll([commit(BUMP)], { author: DEPENDABOT_LOGIN, body: "" })).toEqual([
      NO_ID,
      NO_SECTION,
    ]);
  });

  it("REQ-N-QA-06 rejects when only the commit author is Dependabot", () => {
    const bot = commit(BUMP, DEPENDABOT_EMAIL);
    expect(checkAll([bot], { author: "someone", body: "" })).toEqual([NO_ID, NO_SECTION]);
  });
});
