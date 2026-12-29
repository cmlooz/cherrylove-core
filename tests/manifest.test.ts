import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const EXACT_VERSION = /^\d+\.\d+\.\d+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readManifest(): Record<string, unknown> {
  const manifest: unknown = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  if (!isRecord(manifest)) {
    throw new Error("package.json is not a JSON object");
  }
  return manifest;
}

describe("package manifest", () => {
  it("REQ-N-QA-05 every devDependency is an exact version", () => {
    const devDependencies = readManifest()["devDependencies"];
    const entries = isRecord(devDependencies) ? Object.entries(devDependencies) : [];

    expect(entries.length).toBeGreaterThan(0);
    expect(
      entries.filter(([, version]) => typeof version !== "string" || !EXACT_VERSION.test(version)),
    ).toEqual([]);
  });
});
