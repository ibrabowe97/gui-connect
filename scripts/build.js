import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const distDir = path.join(repoRoot, "dist");

const PUBLIC_FILES = [
  "index.html",
  "services.html",
  "resources.html",
  "projects.html",
  "about.html",
  "contact.html",
  "404.html",
  "style.css",
  "script.js",
  "favicon.svg",
  "_headers",
  "_redirects",
  "robots.txt",
  "sitemap.xml",
];

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const fileName of PUBLIC_FILES) {
  const srcPath = path.join(repoRoot, fileName);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing required public build file: ${fileName}`);
  }
  fs.copyFileSync(srcPath, path.join(distDir, fileName));
}

console.log(`Built ${PUBLIC_FILES.length} public assets into dist/`);
