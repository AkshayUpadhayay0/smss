// Mirrors ClassResponse / Create+UpdateClassRequest.

export interface SchoolClass {
  classId: number;
  schoolId: string;
  className: string;
  classCode?: string | null;
  sequenceOrder: number;
  /** The class students normally move up to; null = the last class (its students pass out). */
  nextClassId?: number | null;
  nextClassName?: string | null;
  statusId?: number | null;
  /** "Active" / "Inactive", resolved by the server so the client never deals in status ids. */
  statusName?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Status is never sent: it changes only through toggle-status. */
export interface ClassRequest {
  className: string;
  classCode: string | null;
  sequenceOrder: number;
  /** Sent on every update (the whole request replaces the stored value); null = the last class. */
  nextClassId: number | null;
  /** Create only: the academic year being set up. The new class is offered in THIS year (the server has no default). */
  academicYearId?: number;
}

/** A list row: display-ready values. */
export interface ClassRow extends Record<string, unknown> {
  classId: number;
  /** 'Yes' / 'No': does the class run in the viewed year (shown with "All classes"). */
  offeredLabel?: string;
  className: string;
  classCode: string;
  sequenceOrder: number;
  nextClassName: string;
  statusName: string;
  isActive: boolean;
}
