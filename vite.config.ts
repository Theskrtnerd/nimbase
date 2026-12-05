import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => ({
  root: "web",
  plugins: [react(), tailwind()],
  resolve: { alias: { "@": fileURLToPath(new URL("./web", import.meta.url)) } },
  server: {
    proxy: {
      "^/(api(?:/|$)|mcp$|setup\\.md$|\\.well-known/)": `http://127.0.0.1:${process.env.PORT ?? loadEnv(mode, ".", "PORT").PORT ?? 4000}`,
    },
  },
  build: { outDir: "../dist/web", emptyOutDir: true },
}));
