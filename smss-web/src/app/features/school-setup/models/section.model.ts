// Mirrors SectionResponse / Create+UpdateSectionRequest.

export interface Section {
  sectionId: number;
  schoolId: string;
  classId: number;
  /** Joined by the server, so the list needs no second lookup. */
  className: string;
  /** The class's display order; used to group sections in class order. */
  classSequenceOrder: number;
  sectionName: string;
  maxStrength?: number | null;
  statusId?: number | null;
  /** "Active" / "Inactive", resolved by the server so the client never deals in status ids. */
  statusName?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Status is never sent: it changes only through toggle-status. */
export interface SectionRequest {
  classId: number;
  sectionName: string;
  maxStrength: number | null;
  /** Create only: the academic year being set up. The new section is offered in THIS year (its class must be offered there). */
  academicYearId?: number;
}

/** A list row: display-ready values. */
export interface SectionRow extends Record<string, unknown> {
  sectionId: number;
  classSequenceOrder: number;
  className: string;
  sectionName: string;
  maxStrength: string;
  statusName: string;
  isActive: boolean;
  /** The class teacher for the chosen academic year ('' = none); only meaningful for active sections. */
  classTeacherId: string;
  classTeacher: string;
  /** 'Yes' / 'No': does the section run in the viewed year (shown with "All sections"). */
  offeredLabel?: string;
}
