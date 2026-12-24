// Pure rules behind scripts/seo-files.mjs, kept apart so they can be tested (node --test scripts/seo-rules.test.mjs).

/** robots.txt "Disallow: /x" blocks every URL that STARTS with /x, so "/attendance-software" is blocked by "/attendance". */
export function robotsClashes(publicPaths, disallowed) {
  return publicPaths.flatMap((path) => disallowed.filter((prefix) => path.startsWith(prefix)).map((prefix) => `${path} is blocked by "Disallow: ${prefix}"`));
}

export function sitemapXml(site, pages) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map((p) => `  <url>\n    <loc>${site}${p.path}</loc>\n${p.lastmod ? `    <lastmod>${p.lastmod}</lastmod>\n` : ''}  </url>\n`).join('') +
    '</urlset>\n'
  );
}

/** Claims the public site must never make: use is free to START, then billed. Looks at the raw text (meta, JSON-LD) and at the text with tags removed. */
export function bannedClaims(text) {
  const banned = /free[\s-]+forever|forever[\s-]+free|free[\s-]+to[\s-]+use|always[\s-]+free/gi;
  const plain = text.replace(/<[^>]+>/g, ' ');
  return [...new Set([...(text.match(banned) ?? []), ...(plain.match(banned) ?? [])].map((m) => m.toLowerCase().replace(/\s+/g, ' ')))];
}
