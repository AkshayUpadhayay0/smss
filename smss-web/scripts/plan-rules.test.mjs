import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiPaidCodes, checkPlans, webPaidCodes } from './plan-rules.mjs';

test('the website and the API list the same paid modules', () => {
  assert.deepEqual(checkPlans(), ['EXAMINATIONS', 'FINANCE', 'INVENTORY', 'SECTION_CHANGE', 'TRANSFER_CERTIFICATES']);
});

test('a difference between the two lists is seen', () => {
  const api = 'const string Finance = "FINANCE"; const string Fees = "FEES"; PaidByDefault = new[] { Finance, Fees };';
  const site = "[FEATURES.FINANCE]: { plan: 'paid' }, [FEATURES.FEES]: { plan: 'core' },";
  assert.notDeepEqual(apiPaidCodes(api), webPaidCodes(site));
});
