import { itemProblem, movementLabel, quantity, returnLines, signedAdjustment, stockLabel, supplierProblem } from '../src/features/admin/inventory/rules';

it('takes the direction of an adjustment from its reason', () => {
  expect(signedAdjustment('DAMAGE', 3, 'IN')).toBe(-3);
  expect(signedAdjustment('OPENING_BALANCE', 3, 'OUT')).toBe(3);
  expect(signedAdjustment('CORRECTION', 3, 'OUT')).toBe(-3);
  expect(movementLabel('ADJUSTMENT', 'LOSS')).toBe('Adjustment: Lost');
});

it('accepts only positive quantities with up to 3 decimals', () => {
  expect(quantity('2.125')).toBe(2.125);
  for (const bad of ['0', '-1', '1.2345', 'x', '']) expect(quantity(bad)).toBeNull();
});

it('never returns more than is outstanding, and needs at least one line', () => {
  const row = (text: string) => ({ issueLineId: 1, itemName: 'Chalk', outstanding: 2, text, condition: 'GOOD' as const });
  expect(returnLines([row('')]).problem).toMatch('at least one');
  expect(returnLines([row('3')]).problem).toMatch('up to 2');
  expect(returnLines([row('2')]).lines).toEqual([{ issueLineId: 1, quantity: 2, condition: 'GOOD', remarks: null }]);
});

it('checks an item and a supplier before saving', () => {
  const item = { name: 'Pen', categoryId: 1, unitId: 1, purchase: '', selling: '', saleable: false, gst: '', minLevel: '0' };
  expect(itemProblem(item)).toBeNull();
  expect(itemProblem({ ...item, saleable: true })).toMatch('selling price');
  expect(itemProblem({ ...item, gst: '101' })).toMatch('GST');
  expect(supplierProblem({ name: 'A', mobile: '', email: '', gstin: '22aaaaa0000a1z5', pan: 'ABCDE1234F' })).toBeNull();
  expect(supplierProblem({ name: 'A', mobile: '12', email: '', gstin: '', pan: '' })).toMatch('mobile');
});

it('shows the worst stock label first', () => {
  const i = { currentQuantity: 0, isLowStock: true, isExpired: false, isExpiringSoon: false };
  expect(stockLabel(i)).toBe('Out of stock');
  expect(stockLabel({ ...i, isExpired: true })).toBe('Expired');
});
