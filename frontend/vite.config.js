import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // acceso a los pesos entrenados y al catálogo de IDs del proyecto
      "@ml": fileURLToPath(new URL("../ml", import.meta.url))
    }
  },
  server: {
    port: 5173,
    fs: { allow: [".."] }
  }
});
