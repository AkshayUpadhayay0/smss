import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { DirectoryFilters, DirectoryPage, DirectoryProfile } from '../models/student-directory.model';

const BASE = '/api/Student/directory';

/** The read-only student directory. The school always comes from the signed-in session on the server. The pages show their own errors. */
@Injectable({ providedIn: 'root' })
export class StudentDirectoryService {
  private readonly api = inject(ApiService);

  list(f: DirectoryFilters): Observable<DirectoryPage> {
    const params: Record<string, string | number> = { page: f.page, pageSize: f.pageSize };
    if (f.classId) params['classId'] = f.classId;
    if (f.sectionId) params['sectionId'] = f.sectionId;
    if (f.search?.trim()) params['search'] = f.search.trim();
    return this.api.get<DirectoryPage>(BASE, params, { skipErrorToast: true });
  }

  get(studentId: string): Observable<DirectoryProfile> {
    return this.api.get<DirectoryProfile>(`${BASE}/${encodeURIComponent(studentId)}`, undefined, { skipErrorToast: true });
  }
}
