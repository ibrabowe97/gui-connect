import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");

function read(fileName) {
  return fs.readFileSync(path.join(repoRoot, fileName), "utf8");
}

const mainPages = [
  { file: "index.html", canonical: "https://app.gui-connect.com/" },
  { file: "services.html", canonical: "https://app.gui-connect.com/services" },
  { file: "resources.html", canonical: "https://app.gui-connect.com/resources" },
  { file: "projects.html", canonical: "https://app.gui-connect.com/projects" },
  { file: "about.html", canonical: "https://app.gui-connect.com/about" },
  { file: "contact.html", canonical: "https://app.gui-connect.com/contact" },
];

const seenTitles = new Set();
const seenDescriptions = new Set();

for (const { file, canonical } of mainPages) {
  const html = read(file);
  assert.match(html, /<html lang="fr">/, `${file} must declare lang="fr"`);

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/);
  assert.ok(titleMatch, `${file} missing <title>`);
  assert.ok(!seenTitles.has(titleMatch[1]), `${file} duplicate <title>: ${titleMatch[1]}`);
  seenTitles.add(titleMatch[1]);

  const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]+)"/);
  assert.ok(descMatch, `${file} missing meta description`);
  assert.ok(
    descMatch[1].length >= 50 && descMatch[1].length <= 165,
    `${file} meta description length (${descMatch[1].length}) out of 50-165 range`,
  );
  assert.ok(!seenDescriptions.has(descMatch[1]), `${file} duplicate meta description`);
  seenDescriptions.add(descMatch[1]);

  assert.ok(
    html.includes(`<link rel="canonical" href="${canonical}" />`),
    `${file} missing canonical ${canonical}`,
  );
  assert.ok(
    html.includes('<meta name="robots" content="index, follow" />'),
    `${file} missing index,follow robots tag`,
  );
  for (const prop of ["og:type", "og:site_name", "og:locale", "og:title", "og:description", "og:url"]) {
    assert.ok(html.includes(`property="${prop}"`), `${file} missing ${prop}`);
  }
  for (const tw of ["twitter:card", "twitter:title", "twitter:description"]) {
    assert.ok(html.includes(`name="${tw}"`), `${file} missing ${tw}`);
  }

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  assert.equal(h1Count, 1, `${file} must contain exactly one <h1>, found ${h1Count}`);

  assert.ok(
    !html.includes("https://api.gui-connect.com"),
    `${file} must not reference retired api.gui-connect.com`,
  );

  for (const targetBlank of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
    assert.match(
      targetBlank[0],
      /rel="noopener noreferrer"/,
      `${file} external target="_blank" link missing rel="noopener noreferrer"`,
    );
  }
}

const notFoundHtml = read("404.html");
assert.ok(
  notFoundHtml.includes('<meta name="robots" content="noindex, nofollow" />'),
  "404.html must be noindex, nofollow",
);
assert.equal((notFoundHtml.match(/<h1[\s>]/g) || []).length, 1);

const indexHtml = read("index.html");
assert.ok(
  indexHtml.includes('type="application/ld+json"'),
  "index.html should include structured JSON-LD",
);

const robotsTxt = read("robots.txt");
assert.ok(robotsTxt.includes("Disallow: /api/"));
assert.ok(robotsTxt.includes("Sitemap: https://app.gui-connect.com/sitemap.xml"));

const sitemapXml = read("sitemap.xml");
for (const { canonical } of mainPages) {
  assert.ok(
    sitemapXml.includes(`<loc>${canonical}</loc>`),
    `sitemap.xml missing <loc>${canonical}</loc>`,
  );
}
assert.ok(!sitemapXml.includes(".html</loc>"), "sitemap.xml should use clean canonical URLs");
assert.ok(!sitemapXml.includes("404"), "sitemap.xml must not include 404");

const headersFile = read("_headers");
for (const requiredHeader of [
  "X-Content-Type-Options: nosniff",
  "X-Frame-Options: DENY",
  "Referrer-Policy: strict-origin-when-cross-origin",
  "Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security: max-age=15552000; includeSubDomains",
  "frame-ancestors 'none'",
  "Cache-Control: public, max-age=0, must-revalidate",
]) {
  assert.ok(headersFile.includes(requiredHeader), `_headers missing: ${requiredHeader}`);
}

const redirectsFile = read("_redirects");
for (const line of redirectsFile.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const [source] = trimmed.split(/\s+/);
  assert.ok(
    source.startsWith("/"),
    `_redirects source must be relative (Cloudflare Pages rejects absolute source URLs): ${line}`,
  );
}
assert.ok(redirectsFile.includes("/partners /projects 301"));

console.log("SEO, sitemap, robots, and edge header checks passed.");
