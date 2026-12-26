import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  root: ".",
  publicDir: "public",
  build: { outDir: "dist-site", emptyOutDir: true }
});
