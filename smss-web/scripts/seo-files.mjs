// Writes public/robots.txt and public/sitemap.xml. Runs before `npm run build`.
//  - The site URL comes from src/environments/environment.ts (the production build's environment): the domain is set in ONE place.
//  - sitemap.xml dates each page by the last commit of the files holding its words (scripts/public-paths.mjs); unknown = no date.
//  - robots.txt disallows every signed-in route, derived from ROUTE_ROLES (src/app/core/config/route-roles.ts), so a new
//    authenticated screen is covered automatically. A public path that such a rule would also block stops the build.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOINDEX_PATHS, PUBLIC_PAGES, PUBLIC_PATHS } from './public-paths.mjs';
import { robotsClashes, sitemapXml } from './seo-rules.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// The developer name must be set (core/config/site.config.ts DEVELOPER_NAME) before any build: it is shown in the footer and the Privacy Policy that Google Play reviews.
const dev = /export const DEVELOPER_NAME\s*=\s*'([^']*)'/.exec(read('src/app/core/config/site.config.ts'));
if (!dev || dev[1].trim() === '' || dev[1].includes('<<') || dev[1].includes('PUT EXACT')) {
  console.error(
    [
      '',
      'BUILD STOPPED: the developer name is not set.',
      "Set DEVELOPER_NAME in src/app/core/config/site.config.ts to the name exactly as it appears on the Google Play Console.",
      'That one constant feeds every place below (nothing else needs editing):',
      '  - src/app/features/public/layout/public-layout.component.ts   footer: "(c) <name>. All rights reserved."',
      '  - src/app/features/public/pages/privacy-policy.component.ts   "Who we are" and "Contact" sections',
      '  - src/app/features/public/public.routes.ts                    Organization structured data (legalName)',
      '  - src/app/core/config/site.config.ts                          SITE_CONFIG.legalName',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

const match = /siteUrl:\s*'([^']+)'/.exec(read('src/environments/environment.ts'));
if (!match) throw new Error('siteUrl not found in src/environments/environment.ts');
const site = match[1].replace(/\/+$/, '');

// Authenticated root segments that are not (or not only) keys of ROUTE_ROLES
const EXTRA_PRIVATE = ['/login', '/parent'];   // /parent = the one-time-link pages (set / reset password, forgot id): never for search engines

// Keys of the ROUTE_ROLES object: lines like   '/school-setup/classes': [ROLES.SCHOOL_ADMIN],
const routeRoles = /export const ROUTE_ROLES[^=]*=\s*\{([\s\S]*?)\n\};/.exec(read('src/app/core/config/route-roles.ts'));
if (!routeRoles) throw new Error('ROUTE_ROLES not found in src/app/core/config/route-roles.ts');
const segments = new Set();
for (const m of routeRoles[1].matchAll(/^\s*'(\/[^']*)'\s*:/gm)) {
  const first = m[1].split('/')[1];
  if (first) segments.add('/' + first);
}
for (const p of EXTRA_PRIVATE) segments.add(p);
const disallowed = [...segments].sort();
const clashes = robotsClashes([...PUBLIC_PATHS, ...NOINDEX_PATHS], disallowed);
if (clashes.length) {
  console.error(['', 'BUILD STOPPED: robots.txt would hide public pages (Disallow matches by prefix):', ...clashes.map((c) => '  - ' + c), ''].join('\n'));
  process.exit(1);
}

// The last commit of the page's files; today when they have uncommitted changes. No git or a shallow clone would give wrong dates, so then there is none.
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function lastModified(sources) {
  try {
    if (git('rev-parse', '--is-shallow-repository') === 'true') return null;
    const paths = [...sources, ':(exclude)*.spec.ts'];
    if (git('status', '--porcelain', '--', ...paths)) return new Date().toISOString().slice(0, 10);
    return git('log', '-1', '--format=%cs', '--', ...paths) || null;
  } catch {
    return null;
  }
}
const sitemap = sitemapXml(site, PUBLIC_PAGES.map((p) => ({ path: p.path, lastmod: lastModified(p.sources) })));

const robots =
  'User-agent: *\n' +
  'Allow: /\n' +
  disallowed.map((p) => `Disallow: ${p}\n`).join('') +
  `\nSitemap: ${site}/sitemap.xml\n`;

writeFileSync(join(root, 'public/sitemap.xml'), sitemap);
writeFileSync(join(root, 'public/robots.txt'), robots);
console.log(`SEO files written for ${site} (${disallowed.length} private paths disallowed)`);
