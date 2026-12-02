import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Där GitHub Pages serverar tillägget */
const SITE_URL = "https://rawburt1.github.io/dod-initiativ/";

type Manifest = { icon: string; action?: { icon: string; popover: string } };

/** Gör manifestets sökvägar till fullständiga URL:er mot `siteUrl` */
function withAbsoluteUrls(manifest: Manifest, siteUrl: string): Manifest {
  const absolute = (path: string) => new URL(path.replace(/^\//, ""), siteUrl).href;
  manifest.icon = absolute(manifest.icon);
  if (manifest.action) {
    manifest.action.icon = absolute(manifest.action.icon);
    manifest.action.popover = absolute(manifest.action.popover);
  }
  return manifest;
}

/**
 * Owlbear Rodeo kan inte använda relativa sökvägar i manifestet: på GitHub Pages (som serverar
 * från en undermapp) pekas t.ex. "index.html" mot domänens rot, och från dev-servern blir det
 * "Invalid URL". Därför skrivs sökvägarna om till fullständiga URL:er, både i dist/manifest.json
 * vid bygge och när dev-servern serverar manifestet.
 */
function absoluteManifestUrls(): Plugin {
  let outDir = "dist";
  let publicDir = "public";
  let isBuild = false;
  return {
    name: "absolute-manifest-urls",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      publicDir = config.publicDir;
      isBuild = config.command === "build";
    },
    configureServer(server) {
      server.middlewares.use("/manifest.json", (req, res) => {
        const manifest = JSON.parse(readFileSync(resolve(publicDir, "manifest.json"), "utf8"));
        // Webbläsarens adress till dev-servern, t.ex. localhost:5173 genom SSH-tunneln
        const siteUrl = `http://${req.headers.host ?? "localhost:5173"}/`;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify(withAbsoluteUrls(manifest, siteUrl), null, 2));
      });
    },
    closeBundle() {
      if (!isBuild) return;
      const file = resolve(outDir, "manifest.json");
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      writeFileSync(file, JSON.stringify(withAbsoluteUrls(manifest, SITE_URL), null, 2) + "\n");
    },
  };
}

export default defineConfig(({ command }) => ({
  // GitHub Pages serverar tillägget från en undermapp, dev-servern från roten
  base: command === "build" ? new URL(SITE_URL).pathname : "/",
  plugins: [absoluteManifestUrls()],
  server: {
    // Fast port så att SSH-tunneln och manifest-URL:en alltid stämmer
    port: 5173,
    strictPort: true,
    // Owlbear Rodeo måste kunna hämta manifest och sidor från dev-servern
    cors: { origin: "https://www.owlbear.rodeo" },
  },
}));
