import { defineConfig } from "nitro";

export default defineConfig({
  // Preserve Worker variables managed in Cloudflare's dashboard when
  // Nitro generates the Wrangler configuration for deployment.
  cloudflare: {
    wrangler: {
      keep_vars: true,
    },
  },
});
