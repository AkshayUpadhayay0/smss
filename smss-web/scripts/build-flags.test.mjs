import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The unit tests run with the development environment swapped in, so the production value can only be checked from the file itself.
const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(web, file), 'utf8');

test('the parent push controls are off in the production build', () => {
  assert.match(read('src/environments/environment.ts'), /^\s*parentPushSettings:\s*false,/m);
  const build = JSON.parse(read('angular.json')).projects['smss-web'].architect.build;
  assert.equal(build.defaultConfiguration, 'production');
  assert.equal(build.configurations.production.fileReplacements, undefined, 'production must use environment.ts as it is');
});
