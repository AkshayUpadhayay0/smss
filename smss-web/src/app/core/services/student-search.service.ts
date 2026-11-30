import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';

/** What the picker searches in: LIVE = students enrolled now, LEFT = students who left / were transferred / passed out, PROMOTION_OUTCOME = enrolments of a year that carry a recorded outcome (needs the year). */
export type StudentSearchScope = 'LIVE' | 'LEFT' | 'PROMOTION_OUTCOME';

/** One row of GET /api/Student/search: only what a person needs to recognise the student. */
export interface StudentSearchResult {
  studentId: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  sectionName: string | null;
  /** "Enrolled", or the outcome in words (Left, Transferred out, Passed out, Promoted, Repeated). */
  label: string;
  yearName: string;
}

/** The student picker's search. The school always comes from the token; at most 20 rows, ordered by name. */
@Injectable({ providedIn: 'root' })
export class StudentSearchService {
  private readonly api = inject(ApiService);

  search(q: string, scope: StudentSearchScope, yearId?: number | null): Observable<StudentSearchResult[]> {
    const params: Record<string, string | number> = { q, scope };
    if (scope === 'PROMOTION_OUTCOME' && yearId) params['yearId'] = yearId;
    return this.api.get<StudentSearchResult[]>('/api/Student/search', params, { skipErrorToast: true }).pipe(map((rows) => rows ?? []));
  }
}
