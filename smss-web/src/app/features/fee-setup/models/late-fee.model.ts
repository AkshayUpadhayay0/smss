// Mirrors LateFeeRuleDto / SaveLateFeeRuleRequest / LateFeePreviewDto. Nothing here ever carries a late fee AMOUNT to the server: it works that out itself.

export type LateFeeRuleType = 'FLAT' | 'PER_DAY' | 'PERCENT';

export const LATE_FEE_RULE_LABELS: Record<LateFeeRuleType, string> = {
  FLAT: 'Flat amount per late installment',
  PER_DAY: 'Amount per day late',
  PERCENT: 'Percent of the overdue amount',
};

export interface LateFeeType {
  feeTypeId: number;
  name: string;
  isActive: boolean;
  /** Only fee types with this on are charged a late fee. */
  appliesLateFee: boolean;
}

export interface LateFeeRule {
  enabled: boolean;
  ruleType: LateFeeRuleType | null;
  amount: number | null;
  percent: number | null;
  graceDays: number;
  capPerDue: number | null;
  taxApplies: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  feeTypes: LateFeeType[];
  /** Some version already effective charges a late fee: an installment can be charged even if today's version is off. */
  charging: boolean;
  /** The school's date in India (yyyy-MM-dd). */
  today: string;
  /** The earliest past date a new version may start from (null: no past date is allowed). */
  earliestEffectiveFrom: string | null;
  /** Newest effective date first. */
  versions: LateFeeVersion[];
}

export interface LateFeeVersion {
  versionId: number;
  effectiveFrom: string;
  /** The rule that existed before versions: it covers every due date. */
  fromBeginning: boolean;
  enabled: boolean;
  ruleType: LateFeeRuleType | null;
  amount: number | null;
  percent: number | null;
  graceDays: number;
  capPerDue: number | null;
  taxApplies: boolean;
  feeTypes: string[];
  createdAt: string | null;
  createdBy: string | null;
  state: 'CURRENT' | 'FUTURE' | 'EARLIER' | 'REPLACED';
  /** Only while the effective date is still in the future. */
  canDelete: boolean;
}

/** What saving would change for installments already overdue, as if each were paid in full today (before tax). */
export interface LateFeeImpact {
  effectiveFrom: string;
  newlyChargeableCount: number;
  newlyChargeableStudents: number;
  newlyChargeableTotal: number;
  changedCount: number;
  changedDifference: number;
  noLongerCount: number;
  noLongerTotal: number;
}

export interface SaveLateFeeRuleRequest {
  enabled: boolean;
  ruleType: LateFeeRuleType | null;
  amount: number | null;
  percent: number | null;
  graceDays: number;
  capPerDue: number | null;
  taxApplies: boolean;
  feeTypeIds: number[];
  /** The new version applies to installments due on or after this date (yyyy-MM-dd). */
  effectiveFrom: string;
}

export interface LateFeePreviewRequest {
  amount?: number | null;
  allocations?: { feeDueId: number; amount: number }[];
  taxTypeId?: number | null;
}

export interface LateFeePreviewLine {
  feeDueId: number;
  feeType: string;
  dueDate: string;
  daysLate: number;
  daysCharged: number;
  baseAmount: number;
  computedTotal: number;
  alreadyCollected: number;
  amount: number;
}

export interface LateFeePreview {
  today: string;
  ruleEnabled: boolean;
  ruleType: LateFeeRuleType | null;
  graceDays: number;
  lines: LateFeePreviewLine[];
  total: number;
  taxName: string | null;
  taxAmount: number;
  note: string | null;
}
