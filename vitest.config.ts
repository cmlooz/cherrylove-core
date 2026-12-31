import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "cobertura"],
      // ADR-014 §7. One glob per folder, so that neither can hide the other.
      thresholds: {
        lines: 80,
        "src/sync/**": { lines: 90 },
        "src/api-client/**": { lines: 90 },
      },
    },
  },
});
