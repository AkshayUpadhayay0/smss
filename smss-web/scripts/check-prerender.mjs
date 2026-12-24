// Runs after ng build (npm run build): every public page must have been prerendered with its own title, description, canonical and h1,
// and be listed in the sitemap. A failure stops the build.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOINDEX_PATHS, PUBLIC_PATHS } from './public-paths.mjs';
import { bannedClaims } from './seo-rules.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist/smss-web/browser');
const site = /siteUrl:\s*'([^']+)'/.exec(readFileSync(join(root, 'src/environments/environment.ts'), 'utf8'))[1].replace(/\/+$/, '');
const sitemap = readFileSync(join(out, 'sitemap.xml'), 'utf8');

const problems = [];
const seen = { title: new Map(), description: new Map(), h1: new Map() };
for (const path of PUBLIC_PATHS) {
  const file = join(out, path, 'index.html');
  if (!existsSync(file)) {
    problems.push(`${path}: no prerendered index.html`);
    continue;
  }
  const html = readFileSync(file, 'utf8');
  const canonical = site + path;
  const h1s = [...html.matchAll(/<h1[\s>][\s\S]*?<\/h1>/g)].map((m) => m[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
  const found = {
    title: /<title>([^<]+)<\/title>/.exec(html)?.[1],
    description: /<meta name="description" content="([^"]+)"/.exec(html)?.[1],
    h1: h1s[0],
  };
  for (const [key, value] of Object.entries(found)) {
    if (!value) problems.push(`${path}: no ${key}`);
    // /contact and /request-demo share a template, but their words differ too
    else if (seen[key].has(value)) problems.push(`${path}: same ${key} as ${seen[key].get(value)}`);
    else seen[key].set(value, path);
  }
  if (h1s.length !== 1) problems.push(`${path}: ${h1s.length} h1 elements`);
  if (!html.includes(`<link rel="canonical" href="${canonical}">`)) problems.push(`${path}: canonical is not ${canonical}`);
  if (!html.includes('<meta name="robots" content="index, follow">')) problems.push(`${path}: not indexable`);
  if ((path.startsWith('/software/') || path === '/free-school-management-software') && !html.includes('"BreadcrumbList"')) problems.push(`${path}: no BreadcrumbList`);
  if (!sitemap.includes(`<loc>${canonical}</loc>`)) problems.push(`${path}: not in sitemap.xml`);
}
for (const path of [...PUBLIC_PATHS, ...NOINDEX_PATHS]) {
  const file = join(out, path, 'index.html');
  if (!existsSync(file)) {
    if (NOINDEX_PATHS.includes(path)) problems.push(`${path}: no prerendered index.html`);
    continue;
  }
  const html = readFileSync(file, 'utf8');
  for (const claim of bannedClaims(html)) problems.push(`${path}: says "${claim}" (the product is free to start, not free for good)`);
  if (!NOINDEX_PATHS.includes(path)) continue;
  if (!html.includes('<meta name="robots" content="noindex, nofollow">')) problems.push(`${path}: should be noindex`);
  if (sitemap.includes(`<loc>${site}${path}</loc>`)) problems.push(`${path}: noindex page is in sitemap.xml`);
}
if (problems.length) {
  console.error(['', 'BUILD STOPPED: prerendered pages are wrong.', ...problems.map((p) => '  - ' + p), ''].join('\n'));
  process.exit(1);
}
console.log(`Prerender check: ${PUBLIC_PATHS.length} public pages have title, description, canonical, h1 and a sitemap entry`);
