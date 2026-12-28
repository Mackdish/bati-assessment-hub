import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tanstackStart({
      server: {
        entry: "server",
      },
    }),
    nitro({
      // Cloudflare Workers by default (Lovable and Workers Builds). Self-hosted servers build
      // with NITRO_PRESET=node_server (see deploy/vps).
      preset: process.env["NITRO_PRESET"] || "cloudflare_module",
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
});
