import { defineConfig } from "vite";

// base "./" : le jeu fonctionne depuis n'importe quel sous-dossier (GitHub Pages).
export default defineConfig({
  base: "./",
  build: { chunkSizeWarningLimit: 1500 },
});
