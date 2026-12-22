import { defineConfig } from "nitro";

export default defineConfig({
  // Lovable publishes dist; Nitro derives server and public paths from this root.
  output: {
    dir: "{{ rootDir }}/dist",
  },
  // Preserve Worker variables managed in Cloudflare's dashboard when
  // Nitro generates the Wrangler configuration for deployment.
  cloudflare: {
    wrangler: {
      keep_vars: true,
      // Cloudflare Workers AI binding used by the incident-to-control mapper.
      ai: { binding: "AI" },
    },
  },
});
