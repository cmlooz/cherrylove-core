import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const PACKAGE_NAME = "@cmlooz/cherrylove-core";
const SUBPATHS = [
  ".",
  "./contract",
  "./api-client",
  "./validation",
  "./sync",
  "./sync/testing",
  "./i18n",
  "./tokens",
];
const SPECIFIERS = SUBPATHS.map((subpath) => `${PACKAGE_NAME}${subpath.slice(1)}`);
const EXPECTED_FILES = [
  "package.json",
  "README.md",
  ...SUBPATHS.flatMap((subpath) => {
    const base = `dist${subpath.slice(1)}/index`;
    return [`${base}.js`, `${base}.d.ts`];
  }),
];
const RESOLUTIONS = [
  { module: "nodenext", moduleResolution: "nodenext" },
  { module: "esnext", moduleResolution: "bundler" },
];
const REPO_DIR = fileURLToPath(new URL("../", import.meta.url));
const TSC_PATH = createRequire(import.meta.url).resolve("typescript/bin/tsc");

// The parent `npm test` exports its own config, which would point a child npm at this repo.
const childEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^npm_(config|package|lifecycle)_/i.test(name)),
);

// Asynchronous so that the Vitest worker stays responsive during the slow steps.
function runNode(args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      args,
      { cwd, env: childEnv, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`${error.message}\n${stdout}\n${stderr}`, { cause: error }));
        } else {
          resolve();
        }
      },
    );
  });
}

function listFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"));
}

function exportedSubpaths(manifestPath: string): string[] {
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("exports" in manifest) ||
    typeof manifest.exports !== "object" ||
    manifest.exports === null
  ) {
    throw new Error("package.json has no exports object");
  }
  return Object.keys(manifest.exports);
}

describe("packed tarball", () => {
  it("REQ-N-ARC-07 each subpath resolves from the packed tarball", async () => {
    const npmCli = process.env["npm_execpath"];
    if (npmCli === undefined) {
      throw new Error("npm_execpath is not defined: run the tests through npm (npm test)");
    }

    const workDir = mkdtempSync(join(tmpdir(), "cherrylove-core-pack-"));
    try {
      const packDir = join(workDir, "pack");
      const consumerDir = join(workDir, "consumer");
      mkdirSync(packDir);
      mkdirSync(consumerDir);

      // `prepack` builds. Its output shares stdout with `--json`, so the folder is read instead.
      await runNode([npmCli, "pack", "--pack-destination", packDir], REPO_DIR);
      const tarballs = readdirSync(packDir).filter((name) => name.endsWith(".tgz"));
      expect(tarballs).toHaveLength(1);

      writeFileSync(
        join(consumerDir, "package.json"),
        JSON.stringify({ private: true, type: "module" }),
      );
      await runNode(
        [
          npmCli,
          "install",
          ...tarballs.map((name) => join(packDir, name)),
          "--offline",
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
        ],
        consumerDir,
      );

      const installedDir = join(consumerDir, "node_modules", ...PACKAGE_NAME.split("/"));
      expect(exportedSubpaths(join(installedDir, "package.json"))).toEqual(SUBPATHS);
      expect(listFiles(installedDir).sort()).toEqual([...EXPECTED_FILES].sort());

      writeFileSync(
        join(consumerDir, "runtime.js"),
        SPECIFIERS.map((specifier) => `await import(${JSON.stringify(specifier)});\n`).join(""),
      );
      await runNode(["runtime.js"], consumerDir);

      // Namespace imports: a JavaScript file without its declarations is then an error.
      const names = SPECIFIERS.map((_, index) => `m${String(index)}`);
      writeFileSync(
        join(consumerDir, "consumer.ts"),
        [
          ...SPECIFIERS.map(
            (specifier, index) =>
              `import * as m${String(index)} from ${JSON.stringify(specifier)};\n`,
          ),
          `export const modules = [${names.join(", ")}];\n`,
        ].join(""),
      );
      for (const resolution of RESOLUTIONS) {
        const config = `tsconfig.${resolution.moduleResolution}.json`;
        writeFileSync(
          join(consumerDir, config),
          JSON.stringify({
            compilerOptions: {
              ...resolution,
              target: "ES2022",
              lib: ["ES2022"],
              types: [],
              strict: true,
              noEmit: true,
              noUncheckedSideEffectImports: true,
              skipLibCheck: false,
            },
            files: ["consumer.ts"],
          }),
        );
        await runNode([TSC_PATH, "-p", config], consumerDir);
      }
    } finally {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 3 });
    }
  }, 120_000);
});
