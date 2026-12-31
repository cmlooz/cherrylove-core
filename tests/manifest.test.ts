import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const EXACT_VERSION = /^\d+\.\d+\.\d+$/;
const CONSUMER_DEPENDENCY_FIELDS = [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
  "bundleDependencies",
  "bundledDependencies",
];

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

function declaredPackages(value: unknown): string[] {
  if (value === undefined || value === false) {
    return [];
  }
  if (Array.isArray(value)) {
    const names: unknown[] = value;
    return names.map((name) => (typeof name === "string" ? name : JSON.stringify(name)));
  }
  return isRecord(value) ? Object.keys(value) : [JSON.stringify(value)];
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

  it("REQ-N-ARC-06 package has no runtime or peer dependencies", () => {
    const manifest = readManifest();
    const offenders = CONSUMER_DEPENDENCY_FIELDS.flatMap((field) => {
      const packages = declaredPackages(manifest[field]);
      return packages.length > 0 ? [`${field}: ${packages.join(", ")}`] : [];
    });

    expect(offenders, `consumers would receive ${offenders.join("; ")}`).toEqual([]);
  });
});
