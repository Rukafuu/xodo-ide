import { defineConfig } from "vite";

export default defineConfig({
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: "chrome105",
    minify: "esbuild",
    rollupOptions: {
      output: {
        // Monaco é grande — isola num chunk separado
        manualChunks: { monaco: ["monaco-editor"] },
      },
    },
  },
});
