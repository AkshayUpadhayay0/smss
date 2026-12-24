import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { SchoolAdminDashboard } from '../models/school-admin-dashboard.model';
import { SchoolEvent } from '../../calendar/models/calendar.model';
import { Notice } from '../../notices/models/notice.model';
import { SchoolAdminAlerts } from '../models/school-admin-alerts.model';
import { RecentAdmission } from '../models/school-admin-lists.model';
import { AttendanceTrend, FeeTrend } from '../models/school-admin-trend.model';

/** School Admin only: the server resolves the school from the token, so no id is sent. */
@Injectable({ providedIn: 'root' })
export class SchoolAdminDashboardService {
  private readonly api = inject(ApiService);

  /** academicYearId omitted = the current year. It only chooses what to LOOK at; it never changes the school's current year. */
  load(academicYearId?: number): Observable<SchoolAdminDashboard> {
    return this.api.get<SchoolAdminDashboard>('/api/Dashboard/school-admin', academicYearId ? { academicYearId } : undefined);
  }

  /** The last 14 school days. Each chart asks for itself and shows its own error, so the page's error toast is switched off. */
  attendanceTrend(academicYearId?: number): Observable<AttendanceTrend> {
    return this.api.get<AttendanceTrend>('/api/Dashboard/school-admin/attendance-trend', academicYearId ? { academicYearId } : undefined, { skipErrorToast: true });
  }

  /** Alerts & Reminders: counts only. Its own call with its own error handling. */
  alerts(academicYearId?: number): Observable<SchoolAdminAlerts> {
    return this.api.get<SchoolAdminAlerts>('/api/Dashboard/school-admin/alerts', academicYearId ? { academicYearId } : undefined, { skipErrorToast: true });
  }

  /** The next events (ones still running included). The calendar's own endpoint; the card shows its own error, so the page's toast is switched off. */
  upcomingEvents(take = 5): Observable<SchoolEvent[]> {
    return this.api.get<SchoolEvent[]>('/api/SchoolEvent/upcoming', { take }, { skipErrorToast: true }).pipe(map((l) => l ?? []));
  }

  /** The newest notices of the school (a School Admin sees every audience). The Notices endpoint with its `take` limit. */
  recentNotices(take = 5): Observable<Notice[]> {
    return this.api.get<Notice[]>('/api/Notice', { take }, { skipErrorToast: true }).pipe(map((l) => l ?? []));
  }

  /** The newest admission applications: name, number, class, date and status only. */
  recentAdmissions(take = 5): Observable<RecentAdmission[]> {
    return this.api.get<RecentAdmission[]>('/api/Dashboard/school-admin/recent-admissions', { take }, { skipErrorToast: true }).pipe(map((l) => l ?? []));
  }

  /** The last 6 months of the viewed year. */
  feeTrend(academicYearId?: number): Observable<FeeTrend> {
    return this.api.get<FeeTrend>('/api/Dashboard/school-admin/fee-trend', academicYearId ? { academicYearId } : undefined, { skipErrorToast: true });
  }
}
