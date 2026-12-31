import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Resolved from this file so that another working directory never loses its own dist/.
rmSync(fileURLToPath(new URL("../dist", import.meta.url)), { recursive: true, force: true });
