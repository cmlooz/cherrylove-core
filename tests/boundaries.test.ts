import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const BOUNDARY_RULES = new Set([
  "no-restricted-imports",
  "no-restricted-syntax",
  "@typescript-eslint/triple-slash-reference",
]);
const TIMEOUT_MS = 180_000;

const ROOT = "src/index.ts";
const CONTRACT = "src/contract/index.ts";
const API_CLIENT = "src/api-client/index.ts";
const VALIDATION = "src/validation/index.ts";
const SYNC = "src/sync/index.ts";
const SYNC_TESTING = "src/sync/testing/index.ts";
const I18N = "src/i18n/index.ts";
const TOKENS = "src/tokens/index.ts";
const ALL_FILES = [ROOT, CONTRACT, API_CLIENT, VALIDATION, SYNC, SYNC_TESTING, I18N, TOKENS];

const eslint = new ESLint({ cwd: ROOT_DIR });

const from = (specifier: string): string => `import "${specifier}";\n`;

async function boundaryErrors(filePath: string, code: string): Promise<string[]> {
  const results = await eslint.lintText(code, { filePath });
  const messages = results.flatMap((result) => result.messages);
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages
    .filter((message) => BOUNDARY_RULES.has(message.ruleId ?? ""))
    .map((message) => message.message);
}

async function expectRejected(filePath: string, code: string): Promise<void> {
  const errors = await boundaryErrors(filePath, code);
  expect(errors.length, `${filePath} should reject ${code}`).toBeGreaterThan(0);
}

async function expectAllowed(filePath: string, code: string): Promise<void> {
  const errors = await boundaryErrors(filePath, code);
  expect(errors, `${filePath} should allow ${code}`).toEqual([]);
}

describe("package boundaries", () => {
  it(
    "REQ-N-ARC-07 lint rejects platform packages and wrong-way imports",
    async () => {
      const forbidden = [
        from("react"),
        from("react-native"),
        from("node:fs"),
        from("fs"),
        from("expo-constants"),
        from("@cmlooz/cherrylove-core"),
        from("react-native-mmkv"),
        from("vitest"),
        '/// <reference lib="dom" />\nexport {};\n',
        '/// <reference types="node" />\nexport {};\n',
        'export const load = (): Promise<unknown> => import("./other.js");\n',
      ];
      for (const file of ALL_FILES) {
        for (const code of forbidden) {
          await expectRejected(file, code);
        }
      }

      const wrongWay: [string, string][] = [
        [CONTRACT, "../sync/index.js"],
        [TOKENS, "../contract/index.js"],
        [VALIDATION, "../sync/index.js"],
        [API_CLIENT, "../validation/index.js"],
        [I18N, "../tokens/index.js"],
        [SYNC, "../tokens/index.js"],
        [SYNC, "./testing/index.js"],
        [SYNC_TESTING, "../../i18n/index.js"],
        [ROOT, "./sync/testing/index.js"],
        [CONTRACT, "../index.js"],
        [CONTRACT, ".."],
        [SYNC_TESTING, "../../index.js"],
        [VALIDATION, "./../sync/index.js"],
        [VALIDATION, "../contract/../sync/index.js"],
      ];
      for (const [file, specifier] of wrongWay) {
        await expectRejected(file, from(specifier));
      }

      const allowed: [string, string][] = [
        [VALIDATION, "../contract/index.js"],
        [API_CLIENT, "../contract/index.js"],
        [I18N, "../contract/other.js"],
        [SYNC, "../contract/index.js"],
        [SYNC, "../validation/index.js"],
        [SYNC, "../api-client/index.js"],
        [SYNC_TESTING, "../index.js"],
        [SYNC_TESTING, "../../contract/index.js"],
        [ROOT, "./contract/index.js"],
        [ROOT, "./sync/index.js"],
        [ROOT, "./tokens/index.js"],
        [CONTRACT, "./other.js"],
        [TOKENS, "./other.js"],
      ];
      for (const [file, specifier] of allowed) {
        await expectAllowed(file, from(specifier));
      }
    },
    TIMEOUT_MS,
  );

  it(
    "REQ-N-ARC-07 lint rejects type imports, re-exports and import types",
    async () => {
      const forbidden = [
        'import type { FC } from "react";\n',
        'export * from "node:fs";\n',
        'export type { Stats } from "fs/promises";\n',
        'export * from "../sync/index.js";\n',
        'export type Sync = typeof import("../sync/index.js");\n',
        'import fs = require("fs");\n',
      ];
      for (const code of forbidden) {
        await expectRejected(CONTRACT, code);
      }
    },
    TIMEOUT_MS,
  );
});
