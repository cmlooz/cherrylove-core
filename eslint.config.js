import { builtinModules } from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// REQ-N-ARC-07, ADR-002: folder -> other folders of src/ it may import.
const ALLOWED_IMPORTS = {
  contract: [],
  tokens: [],
  validation: ["contract"],
  "api-client": ["contract"],
  i18n: ["contract"],
  sync: ["contract", "validation", "api-client"],
};

// Relative specifiers are judged by how far they climb, so each nesting level needs its own block.
const MAX_DEPTH = 8;
const EXTENSIONS = "{ts,tsx,mts,cts}";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const forbid = (regex, message) => ({ regex, message, caseSensitive: true });

const PLATFORM_MESSAGE =
  "REQ-N-ARC-07: src/ is platform-agnostic, so React, React Native, Expo and Node modules are reached only through ports.";
const BARREL_MESSAGE =
  "ADR-002: import the folder you need, because the root barrel and the package name bypass the direction rule.";
const PACKAGE_MESSAGE =
  "REQ-N-ARC-06: the package has no runtime dependencies, so src/ imports only its own files.";
const TESTING_MESSAGE =
  "ADR-002: sync/testing is test code and must not reach the production entry.";

const COMMON_PATTERNS = [
  forbid("^(react|react-dom|react-native)(/|$)", PLATFORM_MESSAGE),
  forbid("^(expo|@expo/|@react-native[^/]*/|node:)", PLATFORM_MESSAGE),
  forbid(`^(${builtinModules.map(escapeRegex).join("|")})(/|$)`, PLATFORM_MESSAGE),
  forbid("^@cmlooz/cherrylove-core(/|$)", BARREL_MESSAGE),
  forbid(
    "//|^\\./(.*/)?\\.\\.?(/|$)|^(\\.\\./)+(\\./|\\.$|.*[^./]/\\.\\.?(/|$))",
    "ADR-002: write relative imports in their shortest form, so that the direction rule can read them.",
  ),
  // Any package, listed above or not: those entries only give a more precise message.
  forbid("^[^.]", PACKAGE_MESSAGE),
];

const boundaries = (...patterns) => ({
  // One reference to the DOM or Node types would open the compiler fence for all of src/.
  "@typescript-eslint/triple-slash-reference": [
    "error",
    { lib: "never", path: "never", types: "never" },
  ],
  "no-restricted-imports": ["error", { patterns: [...COMMON_PATTERNS, ...patterns] }],
  "no-restricted-syntax": [
    "error",
    {
      selector: "ImportExpression",
      message: "ADR-002: dynamic import() bypasses the boundary rules, so use a static import.",
    },
    {
      selector: "TSImportType",
      message: 'ADR-002: import("...") types bypass the boundary rules, so use `import type`.',
    },
  ],
});

// `depth` is the number of directories between src/ and the importing file.
const directionPatterns = (folder, depth) => {
  const allowed = [folder, ...ALLOWED_IMPORTS[folder]];
  const message = `ADR-002: ${folder} may import only from ${allowed.join(", ")}.`;
  return [
    forbid(`^(\\.\\./){${String(depth)}}(?!(${allowed.join("|")})(/|$))`, message),
    forbid(`^(\\.\\./){${String(depth - 1)}}\\.\\.$`, message),
  ];
};

const syncTestingBan = forbid("^((\\./|(\\.\\./)+)testing|(\\.\\./)+sync/testing)(/|$)", TESTING_MESSAGE);

const folderBlocks = Object.keys(ALLOWED_IMPORTS).flatMap((folder) =>
  Array.from({ length: MAX_DEPTH }, (_, index) => ({
    files: [`src/${folder}/${"*/".repeat(index)}*.${EXTENSIONS}`],
    rules: boundaries(
      ...directionPatterns(folder, index + 1),
      ...(folder === "sync" ? [syncTestingBan] : []),
    ),
  })),
);

// Later blocks replace the options of these rules, so the order goes from general to specific.
const boundaryBlocks = [
  { files: ["src/**"], rules: boundaries() },
  {
    files: [`src/*/*.${EXTENSIONS}`],
    rules: boundaries(forbid("^\\.\\.(/(index(\\.[a-z]+)?)?)?$", BARREL_MESSAGE)),
  },
  {
    files: [`src/*.${EXTENSIONS}`],
    rules: boundaries(
      forbid("^\\.(/(index(\\.[a-z]+)?)?)?$", BARREL_MESSAGE),
      forbid("^\\.\\.(/|$)", "ADR-002: src/ must not import from outside itself."),
      forbid("^\\./sync/testing(/|$)", TESTING_MESSAGE),
    ),
  },
  ...folderBlocks,
  // Test helpers of sync may import each other; the direction of sync still applies.
  ...Array.from({ length: MAX_DEPTH - 1 }, (_, index) => ({
    files: [`src/sync/testing/${"*/".repeat(index)}*.${EXTENSIONS}`],
    rules: boundaries(...directionPatterns("sync", index + 2)),
  })),
];

export default defineConfig(
  globalIgnores(["dist/", "coverage/", "node_modules/"]),
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  { files: ["**/*.{js,mjs,cjs}"], extends: [tseslint.configs.disableTypeChecked] },
  boundaryBlocks,
);
