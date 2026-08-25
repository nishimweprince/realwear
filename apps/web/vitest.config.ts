import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    // This host has 4 cores and limited free memory. Unbounded worker
    // threads race to initialize jsdom concurrently and leave `document`
    // unset in some suites, failing tests that never actually touch the
    // code under test. Capping concurrency avoids the resource contention.
    poolOptions: {
      threads: {
        minThreads: 1,
        maxThreads: 2,
      },
    },
  },
});
