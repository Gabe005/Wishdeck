import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Same "@/..." import alias as tsconfig.json, so tests import code exactly like the app does.
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    // Unit tests live next to the code they test: src/lib/env.ts -> src/lib/env.test.ts
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
