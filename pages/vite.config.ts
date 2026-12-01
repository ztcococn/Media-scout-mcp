import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(import.meta.dirname),
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      "/admin/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true
      },
      "/health": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true
      }
    }
  }
});
