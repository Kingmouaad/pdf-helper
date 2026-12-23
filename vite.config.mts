import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import * as fs from "node:fs";
import * as path from "node:path";

const PDFJS_ASSET_DIRS = ["cmaps", "standard_fonts", "iccs", "wasm"] as const;

function pdfjsAssetsPlugin(): Plugin {
  const pdfjsRoot = path.resolve(__dirname, "node_modules/pdfjs-dist");

  return {
    name: "pdfjs-assets",
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const cleanPath = decodeURIComponent((req.url || "/").split("?")[0]);
        const rel = cleanPath.replace(/^\/+/, "");
        const target = path.resolve(pdfjsRoot, rel);
        if (!target.startsWith(pdfjsRoot)) {
          res.statusCode = 403;
          res.end();
          return;
        }
        fs.stat(target, (err, stat) => {
          if (err || !stat.isFile()) {
            next();
            return;
          }
          const ext = path.extname(target).toLowerCase();
          const mime =
            ext === ".wasm"
              ? "application/wasm"
              : ext === ".mjs" || ext === ".js"
                ? "application/javascript"
                : ext === ".json"
                  ? "application/json"
                  : "application/octet-stream";
          res.setHeader("Content-Type", mime);
          fs.createReadStream(target).pipe(res);
        });
      });
    },
    writeBundle(options) {
      const outDir = options.dir || path.resolve(__dirname, "dist");
      const destBase = path.join(outDir, "pdfjs");
      for (const folder of PDFJS_ASSET_DIRS) {
        const src = path.join(pdfjsRoot, folder);
        const dest = path.join(destBase, folder);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true, force: true });
        }
      }
    },
  };
}

/** `npm run dev` puts small scripts inside the page. The built app has none, so there index.html forbids them. */
function devInlineScripts(): Plugin {
  return {
    name: "dev-inline-scripts",
    apply: "serve",
    transformIndexHtml: (html) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssetsPlugin(), devInlineScripts()],
  base: "./",
  resolve: {
    // The legacy build brings Math.sumPrecise, which Electron 41 lacks. Without it, many fonts
    // inside a PDF fail to load. The worker (src/pdf/pdfWorker.ts) must be from the same build.
    alias: [{ find: /^pdfjs-dist$/, replacement: "pdfjs-dist/legacy/build/pdf.mjs" }],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
