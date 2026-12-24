import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bannedClaims } from './seo-rules.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const filesUnder = (dir) => readdirSync(join(web, dir), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.(ts|html)$/.test(e.name) && !e.name.endsWith('.spec.ts'))
  .map((e) => join(e.parentPath, e.name));

test('no public page or structured data claims the product is free for good', () => {
  const files = [...filesUnder('src/app/features/public'), join(web, 'src/app/core/config/site.config.ts'), join(web, 'src/index.html')];
  assert.ok(files.length > 20, 'the public sources were not found');
  const found = files.flatMap((f) => bannedClaims(readFileSync(f, 'utf8')).map((c) => `${f}: ${c}`));
  assert.deepEqual(found, []);
});

test('the claim is seen in text, across tags and in JSON-LD', () => {
  assert.deepEqual(bannedClaims('Core modules are Free  Forever.'), ['free forever']);
  assert.deepEqual(bannedClaims('<p>free <strong>forever</strong></p>'), ['free forever']);
  assert.deepEqual(bannedClaims('{"description":"free-to-use software"}'), ['free-to-use']);
  assert.deepEqual(bannedClaims('Free to start.'), []);
});
