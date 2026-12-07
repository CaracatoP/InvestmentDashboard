import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // Vendor chunk stays cached across deploys.
      output: { manualChunks: { vendor: ["react", "react-dom", "react-router-dom"] } }
    }
  },
  server: {
    port: 5173
  }
});
