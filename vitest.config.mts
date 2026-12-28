import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": local("./src"),
      // "server-only" throws outside React Server Components; neutral in unit tests.
      "server-only": local("./tests/unit/server-only-stub.ts"),
    },
  },
  test: {
    // Reset calls and implementations between tests (vi.fn(impl) goes back to impl).
    mockReset: true,
    // Above asyncUtilTimeout (setup-dom.ts), so that a failed wait reports what is missing.
    testTimeout: 20_000,
    unstubEnvs: true,
    unstubGlobals: true,
    server: {
      // Processed by Vite so that their imports of "next/*" resolve (Next has no "exports" map).
      deps: { inline: ["next-auth", "next-intl"] },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          setupFiles: ["tests/unit/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "components",
          environment: "jsdom",
          include: ["tests/unit/**/*.test.tsx"],
          setupFiles: ["tests/unit/setup.ts", "tests/unit/setup-dom.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/generated/**", "src/types/**"],
      reporter: ["text", "html"],
      // `pnpm test:coverage` (CI) fails below these percentages.
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
