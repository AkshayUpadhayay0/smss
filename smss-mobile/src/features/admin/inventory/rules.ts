// Pure rules of the school store (unit-tested), the same as the web's. The server is the authority.

/** A quantity without trailing zeros: 5, 2.5, 0.125. */
export const qty = (n: number) => String(Math.round(n * 1000) / 1000);

export const stockLabel = (i: { currentQuantity: number; isLowStock: boolean; isExpired: boolean; isExpiringSoon: boolean }) =>
  i.isExpired ? 'Expired' : i.currentQuantity <= 0 ? 'Out of stock' : i.isLowStock ? 'Low stock' : i.isExpiringSoon ? 'Expiring soon' : 'In stock';

const MOVEMENTS: Record<string, string> = {
  OPENING: 'Opening balance', STOCK_IN: 'Stock in', ADJUSTMENT: 'Adjustment', ISSUE: 'Issued', RETURN: 'Returned', STOCK_IN_VOID: 'Stock-in voided', ISSUE_VOID: 'Issue voided',
};
export const REASONS: Record<string, string> = { OPENING_BALANCE: 'Opening balance', DAMAGE: 'Damaged', LOSS: 'Lost', EXPIRED: 'Expired', CORRECTION: 'Count correction' };
export const movementLabel = (type: string, reason: string | null) =>
  type === 'ADJUSTMENT' && reason ? `Adjustment: ${REASONS[reason] ?? reason}` : (MOVEMENTS[type] ?? type);
export const signed = (n: number) => (n > 0 ? `+${qty(n)}` : qty(n));

/** The signed change of an adjustment: the person types a positive amount, the reason gives the direction. */
export function signedAdjustment(reason: string, amount: number, correction: 'IN' | 'OUT') {
  const out = reason === 'DAMAGE' || reason === 'LOSS' || reason === 'EXPIRED' || (reason === 'CORRECTION' && correction === 'OUT');
  return out ? -Math.abs(amount) : Math.abs(amount);
}

/** A typed quantity: greater than 0, at most 3 decimals. Null when it is not one. */
export const quantity = (text: string) => (/^\d+(\.\d{1,3})?$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null);
/** Typed money: 0 or more, at most 2 decimals. Null when it is not. */
export const money = (text: string) => (/^\d+(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : null);

export interface ItemForm {
  name: string; categoryId: number | null; unitId: number | null; purchase: string; selling: string; saleable: boolean; gst: string; minLevel: string;
}
export function itemProblem(f: ItemForm): string | null {
  if (!f.name.trim()) return 'Enter the item name.';
  if (f.categoryId === null) return 'Choose a category.';
  if (f.unitId === null) return 'Choose a unit.';
  if (f.purchase.trim() && money(f.purchase) === null) return 'Purchase price: 0 or more, at most 2 decimals.';
  if (f.selling.trim() && money(f.selling) === null) return 'Selling price: 0 or more, at most 2 decimals.';
  if (f.saleable && !f.selling.trim()) return 'A saleable item needs a selling price.';
  if (f.gst.trim() && (money(f.gst) === null || Number(f.gst) > 100)) return 'GST must be between 0 and 100.';
  if (f.minLevel.trim() && Number(f.minLevel) !== 0 && quantity(f.minLevel) === null) return 'Minimum level: 0 or more, at most 3 decimals.';
  return null;
}

export function supplierProblem(f: { name: string; mobile: string; email: string; gstin: string; pan: string }): string | null {
  if (!f.name.trim()) return 'Enter the supplier name.';
  if (f.mobile.trim() && !/^[0-9+\-\s()]{7,20}$/.test(f.mobile.trim())) return 'Enter a valid mobile number.';
  if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return 'Enter a valid email address.';
  if (f.gstin.trim() && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin.trim().toUpperCase())) return 'GSTIN must be 15 characters, e.g. 22AAAAA0000A1Z5.';
  if (f.pan.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(f.pan.trim().toUpperCase())) return 'PAN must be 10 characters, e.g. ABCDE1234F.';
  return null;
}

export const categoryProblem = (name: string, code: string) =>
  !name.trim() ? 'Enter the category name.' : !/^[A-Za-z0-9_-]+$/.test(code.trim()) ? 'Code: letters, numbers, hyphen and underscore only.' : null;

/** The lines of a return that have something typed. A problem when one is wrong or nothing was typed. */
export function returnLines(rows: { issueLineId: number; itemName: string; outstanding: number; text: string; condition: 'GOOD' | 'DAMAGED' }[]) {
  const filled = rows.filter((r) => r.text.trim() !== '');
  if (!filled.length) return { problem: 'Enter the quantity that came back on at least one line.', lines: [] };
  const bad = filled.find((r) => quantity(r.text) === null || Number(r.text) > r.outstanding);
  if (bad) return { problem: `${bad.itemName}: enter up to ${qty(bad.outstanding)}.`, lines: [] };
  return { problem: null, lines: filled.map((r) => ({ issueLineId: r.issueLineId, quantity: Number(r.text), condition: r.condition, remarks: null })) };
}
