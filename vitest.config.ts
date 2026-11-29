import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include: ["tests/*.test.ts"] } },
      {
        test: {
          name: "web",
          environment: "jsdom",
          include: ["tests/web/*.test.tsx"],
        },
      },
    ],
  },
});
