/**
 * Shared test cases for the late fee arithmetic. The SAME list is run through the TypeScript mirror (late-fee-math.spec.ts) and through the server's LateFeeMath
 * (smss-api-tests/LateFeeMathWebMirrorTests.cs reads the JSON between the markers below), so the example on the Late fee page and the real charge agree.
 * `expected` is the charge (null = nothing charged) and the days counted after the grace days.
 * Keep the JSON strict (double quotes, no comments inside the markers).
 */
export interface LateFeeCase {
  name: string;
  type: 'FLAT' | 'PER_DAY' | 'PERCENT';
  amount: number | null;
  percent: number | null;
  graceDays: number;
  capPerDue: number | null;
  daysLate: number;
  applied: number;
  alreadyCollected: number;
  expected: { amount: number; daysCharged: number; total: number } | null;
}

// BEGIN JSON
export const LATE_FEE_CASES: LateFeeCase[] = [
  { "name": "flat, 15 days late, no grace", "type": "FLAT", "amount": 50, "percent": null, "graceDays": 0, "capPerDue": null, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 50, "daysCharged": 15, "total": 50 } },
  { "name": "flat, exactly at the end of the grace period", "type": "FLAT", "amount": 50, "percent": null, "graceDays": 5, "capPerDue": null, "daysLate": 5, "applied": 5000, "alreadyCollected": 0, "expected": null },
  { "name": "flat, one day beyond grace", "type": "FLAT", "amount": 50, "percent": null, "graceDays": 5, "capPerDue": null, "daysLate": 6, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 50, "daysCharged": 1, "total": 50 } },
  { "name": "flat, capped", "type": "FLAT", "amount": 500, "percent": null, "graceDays": 0, "capPerDue": 200, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 200, "daysCharged": 15, "total": 200 } },
  { "name": "flat, already collected", "type": "FLAT", "amount": 50, "percent": null, "graceDays": 0, "capPerDue": null, "daysLate": 15, "applied": 5000, "alreadyCollected": 50, "expected": null },
  { "name": "per day, no grace", "type": "PER_DAY", "amount": 10, "percent": null, "graceDays": 0, "capPerDue": null, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 150, "daysCharged": 15, "total": 150 } },
  { "name": "per day, with grace", "type": "PER_DAY", "amount": 10, "percent": null, "graceDays": 5, "capPerDue": null, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 100, "daysCharged": 10, "total": 100 } },
  { "name": "per day, with grace and a cap", "type": "PER_DAY", "amount": 10, "percent": null, "graceDays": 5, "capPerDue": 60, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 60, "daysCharged": 10, "total": 60 } },
  { "name": "per day, grace covers every late day", "type": "PER_DAY", "amount": 10, "percent": null, "graceDays": 15, "capPerDue": null, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": null },
  { "name": "per day, rounding half away from zero", "type": "PER_DAY", "amount": 0.335, "percent": null, "graceDays": 0, "capPerDue": null, "daysLate": 3, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 1.01, "daysCharged": 3, "total": 1.01 } },
  { "name": "percent, no grace", "type": "PERCENT", "amount": null, "percent": 2, "graceDays": 0, "capPerDue": null, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 100, "daysCharged": 15, "total": 100 } },
  { "name": "percent, grace and a cap", "type": "PERCENT", "amount": null, "percent": 2, "graceDays": 5, "capPerDue": 80, "daysLate": 15, "applied": 5000, "alreadyCollected": 0, "expected": { "amount": 80, "daysCharged": 10, "total": 80 } },
  { "name": "percent, rounding half away from zero", "type": "PERCENT", "amount": null, "percent": 1.5, "graceDays": 0, "capPerDue": null, "daysLate": 15, "applied": 333.33, "alreadyCollected": 0, "expected": { "amount": 5, "daysCharged": 15, "total": 5 } },
  { "name": "percent, not late", "type": "PERCENT", "amount": null, "percent": 2, "graceDays": 0, "capPerDue": null, "daysLate": 0, "applied": 5000, "alreadyCollected": 0, "expected": null },
  { "name": "percent, cap already partly collected", "type": "PERCENT", "amount": null, "percent": 10, "graceDays": 0, "capPerDue": 100, "daysLate": 15, "applied": 5000, "alreadyCollected": 60, "expected": { "amount": 40, "daysCharged": 15, "total": 100 } },
  { "name": "nothing applied", "type": "FLAT", "amount": 50, "percent": null, "graceDays": 0, "capPerDue": null, "daysLate": 15, "applied": 0, "alreadyCollected": 0, "expected": null }
];
// END JSON
