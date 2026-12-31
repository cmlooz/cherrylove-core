import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const CONFIG_PATH = fileURLToPath(new URL("../src/tsconfig.json", import.meta.url));
const SRC_DIR = fileURLToPath(new URL("../src/", import.meta.url));
// Never written to disk: the compiler host serves it from memory.
const PROBE_PATH = `${SRC_DIR.replaceAll("\\", "/")}__fence_probe__.ts`;

function resolveOptions(): ts.CompilerOptions {
  const file = ts.readConfigFile(CONFIG_PATH, (path) => ts.sys.readFile(path));
  if (file.error) {
    throw new Error(ts.flattenDiagnosticMessageText(file.error.messageText, "\n"));
  }
  const parsed = ts.parseJsonConfigFileContent(
    file.config,
    ts.sys,
    SRC_DIR,
    undefined,
    CONFIG_PATH,
  );
  if (parsed.errors.length > 0) {
    throw new Error(
      parsed.errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, "\n")).join("\n"),
    );
  }
  return parsed.options;
}

function diagnose(source: string): string[] {
  const options = resolveOptions();
  const base = ts.createCompilerHost(options);
  const host: ts.CompilerHost = {
    ...base,
    fileExists: (name) => name === PROBE_PATH || base.fileExists(name),
    readFile: (name) => (name === PROBE_PATH ? source : base.readFile(name)),
    getSourceFile: (name, languageVersion, onError, shouldCreate) =>
      name === PROBE_PATH
        ? ts.createSourceFile(name, source, languageVersion, true)
        : base.getSourceFile(name, languageVersion, onError, shouldCreate),
  };

  const program = ts.createProgram([PROBE_PATH], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

describe("compiler fence", () => {
  it("REQ-N-ARC-07 src compiles without DOM or Node types", () => {
    const options = resolveOptions();
    expect(options.types).toEqual([]);
    expect(options.lib).toEqual(["lib.es2022.d.ts"]);
    expect(options.strict).toBe(true);

    expect(
      diagnose("export const doubled: number[] = [1, 2].map((n) => n * 2);\n"),
    ).toEqual([]);
    expect(diagnose("export const node = document;\n")).toEqual([
      expect.stringContaining("'document'"),
    ]);
    expect(diagnose("export const env = process;\n")).toEqual([
      expect.stringContaining("'process'"),
    ]);
    expect(diagnose('import "node:fs";\nexport {};\n')).toEqual([
      expect.stringContaining("node:fs"),
    ]);
  }, 30_000);
});
