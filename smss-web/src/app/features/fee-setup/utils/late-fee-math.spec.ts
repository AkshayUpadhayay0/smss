import { LATE_FEE_CASES } from './late-fee-cases';
import { lateFeeCharge, round2 } from './late-fee-math';

describe('late fee example maths (a mirror of the server LateFeeMath)', () => {
  it.each(LATE_FEE_CASES.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const r = lateFeeCharge({ type: c.type, amount: c.amount, percent: c.percent, graceDays: c.graceDays, capPerDue: c.capPerDue }, c.daysLate, c.applied, c.alreadyCollected);
    if (c.expected === null) {
      expect(r).toBeNull();
    } else {
      expect(r).not.toBeNull();
      expect({ amount: r!.amount, daysCharged: r!.daysCharged, total: r!.computedTotal }).toEqual(c.expected);
    }
  });

  it('rounds half away from zero', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(4.99995)).toBe(5);
    expect(round2(2.5)).toBe(2.5);
  });
});
