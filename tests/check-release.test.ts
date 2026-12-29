import { describe, expect, it } from "vitest";
import { checkRelease } from "../scripts/check-release.ts";

describe("checkRelease", () => {
  it("REQ-N-ARC-07 release check rejects a tag that differs from the package version", () => {
    for (const tag of ["v0.1.1", "0.1.0", "v0.1.0-rc.1"]) {
      expect(checkRelease({ tag, version: "0.1.0", onMain: true })).toEqual([
        expect.stringContaining("differs from package version"),
      ]);
    }
  });

  it("REQ-N-ARC-07 release check rejects a commit outside main", () => {
    expect(checkRelease({ tag: "v0.1.0", version: "0.1.0", onMain: false })).toEqual([
      expect.stringContaining("not on origin/main"),
    ]);
  });

  it("REQ-N-ARC-07 release check rejects a prerelease or a malformed version", () => {
    for (const version of ["0.1.0-rc.1", "0.1.0+build.1", "0.1", "01.0.0"]) {
      expect(checkRelease({ tag: `v${version}`, version, onMain: true })).toEqual([
        expect.stringContaining("is not x.y.z"),
      ]);
    }
  });

  it("REQ-N-ARC-07 release check accepts a matching release on main", () => {
    expect(checkRelease({ tag: "v0.1.0", version: "0.1.0", onMain: true })).toEqual([]);
  });
});
