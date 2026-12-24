// The free/paid list the website states (features/public/config/plans.ts) against the API's list of features locked for a new school
// (FeatureCodes.PaidByDefault in FeatureLock.cs). `npm run build` stops when they differ.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function webPaidCodes(plansSource) {
  return [...plansSource.matchAll(/\[FEATURES\.([A-Z_]+)\]:\s*\{\s*plan:\s*'paid'/g)].map((m) => m[1]).sort();
}

export function apiPaidCodes(featureLockSource) {
  const codes = new Map([...featureLockSource.matchAll(/const string (\w+) = "([A-Z_]+)";/g)].map((m) => [m[1], m[2]]));
  const list = /PaidByDefault\s*=\s*new\[\]\s*\{([^}]*)\}/.exec(featureLockSource);
  if (!list) throw new Error('FeatureCodes.PaidByDefault was not found in FeatureLock.cs');
  return list[1].split(',').map((s) => s.trim()).filter(Boolean).map((name) => codes.get(name) ?? name).sort();
}

const web = join(dirname(fileURLToPath(import.meta.url)), '..');

export function checkPlans() {
  const site = webPaidCodes(readFileSync(join(web, 'src/app/features/public/config/plans.ts'), 'utf8'));
  const api = apiPaidCodes(readFileSync(join(web, '../smss-api/smss-api-service-layer/helper/FeatureLock.cs'), 'utf8'));
  if (site.join() !== api.join()) {
    throw new Error(`The website's paid modules differ from the API's.\n  website (plans.ts):        ${site.join(', ')}\n  API (PaidByDefault):       ${api.join(', ')}`);
  }
  return site;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    console.log(`Plan check: the website and the API agree on ${checkPlans().length} paid modules`);
  } catch (e) {
    console.error(`\nBUILD STOPPED: ${e.message}\n`);
    process.exit(1);
  }
}
