import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { robotsClashes, sitemapXml } from './seo-rules.mjs';

const disallowed = ['/admissions', '/attendance', '/parent', '/school-setup'];

test('a public path that starts with a blocked prefix is reported', () => {
  assert.deepEqual(robotsClashes(['/attendance-software'], disallowed), ['/attendance-software is blocked by "Disallow: /attendance"']);
  assert.equal(robotsClashes(['/admissions', '/parents-guide'], disallowed).length, 2);
});

test('pages under /software/ and the home page are not blocked', () => {
  assert.deepEqual(robotsClashes(['/', '/software/attendance', '/software/admissions', '/register'], disallowed), []);
});

test('a page with no known date gets no lastmod', () => {
  const xml = sitemapXml('https://example.test', [{ path: '/a', lastmod: '2026-01-02' }, { path: '/b', lastmod: null }]);
  assert.match(xml, /<loc>https:\/\/example\.test\/a<\/loc>\n    <lastmod>2026-01-02<\/lastmod>/);
  assert.equal(xml.match(/<lastmod>/g).length, 1);
});
