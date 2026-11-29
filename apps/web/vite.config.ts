import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

// relative base: the site works under any path (GitHub Pages included).
// Mode "lan" (pnpm dev:lan, pnpm preview:lan) serves the site in HTTPS on the
// local network with a self-signed certificate, for trying it on phones and
// tablets: service worker, camera and installation need a secure context.
export default defineConfig(({ mode }) => {
  const lan = mode === "lan";
  return {
    base: "./",
    plugins: [tailwindcss(), svelte(), ...(lan ? [basicSsl({ name: "iflok-dev" })] : [])],
    worker: { format: "es" },
    server: { fs: { allow: ["../.."] }, host: lan },
    preview: { host: lan },
  };
});
