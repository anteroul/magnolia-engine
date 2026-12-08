import { defineConfig } from "vite";

// Builds src/engine as an importable ES module library into lib/.
// The benchmark page is built separately by vite.config.ts.
export default defineConfig({
  publicDir: false,
  build: {
    target: "esnext",
    outDir: "lib",
    lib: {
      entry: "src/engine/index.ts",
      formats: ["es"],
      fileName: "magnolia-engine",
    },
    rollupOptions: {
      external: ["gl-matrix"],
    },
  },
});
