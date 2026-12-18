import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { global: "globalThis" },
  // `npm run phone` serves through a Cloudflare quick tunnel (https) so phones can use passkeys.
  server: { allowedHosts: [".trycloudflare.com"] },
});
