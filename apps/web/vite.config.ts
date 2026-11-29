import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Plugin } from "vite";

// Writes dist/sw.js from sw.js with the list of the files to keep offline
// (everything but the presentation video, which is cached when watched) and
// a version computed from their contents.
function serviceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "iflok-service-worker",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir.startsWith("/") ? c.build.outDir : join(c.root, c.build.outDir);
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name);
          if (statSync(p).isDirectory()) walk(p);
          else files.push(relative(outDir, p).split(sep).join("/"));
        }
      };
      walk(outDir);
      const precache = files.filter((f) => f !== "sw.js" && !f.endsWith(".mp4") && !f.endsWith(".map")).sort();
      const hash = createHash("sha256");
      for (const f of precache) hash.update(f).update(readFileSync(join(outDir, f)));
      const template = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
      writeFileSync(join(outDir, "sw.js"), template
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__PRECACHE__", JSON.stringify(["./", ...precache.map((f) => "./" + f)], null, 1)));
    },
  };
}

// relative base: the site works under any path (GitHub Pages included).
// Mode "lan" (pnpm dev:lan, pnpm preview:lan) serves the site in HTTPS on the
// local network with a self-signed certificate, for trying it on phones and
// tablets: service worker, camera and installation need a secure context.
export default defineConfig(({ mode }) => {
  const lan = mode === "lan";
  return {
    base: "./",
    plugins: [tailwindcss(), svelte(), serviceWorker(), ...(lan ? [basicSsl({ name: "iflok-dev" })] : [])],
    worker: { format: "es" },
    server: { fs: { allow: ["../.."] }, host: lan },
    preview: { host: lan },
  };
});
