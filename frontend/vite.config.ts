import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = dirname(fileURLToPath(import.meta.url));
const hstsHeaderPlugin = {
  name: "cleardata-hsts-header",
  configureServer(server: { middlewares: { use: (handler: (request: unknown, response: { setHeader: (name: string, value: string) => void }, next: () => void) => void) => void } }) {
    server.middlewares.use((_request, response, next) => {
      response.setHeader("Strict-Transport-Security", "max-age=31536000");
      next();
    });
  },
  configurePreviewServer(server: { middlewares: { use: (handler: (request: unknown, response: { setHeader: (name: string, value: string) => void }, next: () => void) => void) => void } }) {
    server.middlewares.use((_request, response, next) => {
      response.setHeader("Strict-Transport-Security", "max-age=31536000");
      next();
    });
  },
};

export default defineConfig({
  // Quick Tunnels use a fresh random hostname under this domain each run.
  server: {
    allowedHosts: [".trycloudflare.com"],
    headers: { "Strict-Transport-Security": "max-age=31536000" },
  },
  preview: { headers: { "Strict-Transport-Security": "max-age=31536000" } },
  plugins: [
    hstsHeaderPlugin,
    tanstackStart({
      start: { entry: "../backend/start" },
      server: { entry: "../backend/server" },
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@frontend": resolve(frontendRoot, "src"),
      "@backend": resolve(frontendRoot, "../backend"),
    },
  },
});
