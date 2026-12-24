import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { featureForUrl } from '../../core/config/features';
import { FeatureService } from '../../core/services/feature.service';
import { clearSessions, makeUser, seedSession } from '../../core/testing/auth-test-utils';
import { ChildDashboardComponent } from '../family/pages/child-dashboard/child-dashboard.component';
import { FamilyHomeComponent } from '../family/pages/family-home/family-home.component';
import { StudentMyFeesComponent } from '../students/components/student-my-fees/student-my-fees.component';
import { StudentFeesTabComponent } from '../students/components/student-fees-tab/student-fees-tab.component';
import { StudentProfileComponent } from '../students/pages/student-profile/student-profile.component';
import { DashboardPageComponent } from './pages/dashboard-page/dashboard-page.component';
import { dashboard as schoolAdminDashboard } from './utils/school-admin-dashboard.testing';

/**
 * Every module locked, once for each web role: nothing of a locked module is on screen, nothing locked is asked for, nothing reads as an error, and a dashboard
 * with nothing left says so. (A Store Keeper has no dashboard: feature.guard.spec shows they land on the "paid version" page.)
 */
const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const YEAR = { academicYearId: 7, schoolId: 'S', yearName: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: true, statusName: 'Active', isClosed: false };
const SESSION = { academicYearId: 7, academicYearName: '2026-27', academicYearIsCurrent: true, academicYearIsClosed: false, currentYearName: '2026-27', viewingNote: null, hasFeeSetup: true, partsUnavailable: [] };

const PRINCIPAL = {
  ...SESSION, today: '2026-12-10',
  stats: { totalStudents: 420, totalStaff: 31, attendanceMarkedToday: 400, attendancePresentToday: 372, attendancePercentToday: 93, feeTotalDue: 1000, feeCollected: 600, feeOutstanding: 400 },
  attendanceTrend: [], alerts: { pendingEmployeeLeaves: 3, applicationsWaitingToBeConfirmed: 2, studentsWithPendingDocuments: 5, parentDetailsToComplete: 8 },
  recentPublications: [], upcomingEvents: [], recentNotices: [],
};
const ACCOUNTANT = {
  ...SESSION, today: '2026-12-10',
  stats: { collectedToday: 1, collectedThisMonth: 1, lateFeeToday: 0, lateFeeThisMonth: 0, totalReceivedToday: 1, totalReceivedThisMonth: 1, outstanding: 1, overdueCount: 1, overdueAmount: 1, upcomingCount: 1, upcomingAmount: 1, upcomingDays: 7 },
  collectionTrend: [], recentPayments: [{ paymentId: 1, receiptNumber: 'RCP-2026-0001', studentId: 'DPS001ST001', studentName: 'Abhinav Kumar', amount: 5000, paymentMode: 'UPI', paymentDate: '2026-12-01T05:00:00Z' }],
};
const TEACHER = {
  today: '2026-12-10', profile: { employeeId: 'DPS001EM001', fullName: 'Anita Verma', designationName: 'Teacher', departmentName: 'Science', photoUrl: null },
  classTeacherOf: [{ classId: 5, className: 'Class 5', sectionId: 9, sectionName: 'A' }], subjectsTaught: ['Maths'], totalStudents: 30, feePending: 4, presentToday: 26, absentToday: 3,
  notMarkedYet: false, unmarkedSections: 0, upcomingEvents: [], recentNotices: [], partsUnavailable: [],
};
const STUDENT = {
  profile: { studentId: 'DPS001ST001', fullName: 'Asha Verma', admissionNumber: 'A1', className: 'Class 5', sectionName: 'A', rollNumber: '7', profilePhotoUrl: null },
  attendance: null, eventsCount: 4, unreadNoticesCount: 2, today: '2026-12-10', todayClasses: [], recentNotices: [], upcomingEvents: [], recentResults: [], recentLeave: [],
};
const MY_FEES = {
  hasFees: true, academicYearName: '2026-27', overallStatus: 'Overdue', totalDue: 1000, totalPaid: 500, balance: 500, overdueCount: 1, overdueAmount: 500, earlierYearsOutstanding: 200,
  earlierYears: [], earlierDues: [], dues: [{ feeTypeName: 'Tuition', dueDate: '2026-11-01', amountDue: 1000, amountPaid: 500, balance: 500, status: 'Overdue' }], heads: [],
  payments: [{ paymentId: 3, receiptNumber: 'RCP-2026-0003', paymentDate: '2026-11-02T05:00:00Z', paymentMode: 'Cash', amount: 500 }],
};
const CHILD = { studentId: 'S1', fullName: 'Aarav Rao', readOnly: false, attendanceToday: 'Present', feeDueNow: 500, feeEarlierYears: 100 };

describe('Every module locked', () => {
  let http: HttpTestingController;
  let asked: string[];

  function render<T>(component: Type<T>, role: string, answers: Record<string, unknown>, inputs: Record<string, unknown> = {}): ComponentFixture<T> {
    clearSessions();
    const userType = role === 'Student' ? 'Student' : role === 'Guardian' ? 'Guardian' : 'Employee';
    seedSession({ user: makeUser({ schoolId: 'S', roles: [role], userType }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    asked = [];
    TestBed.inject(FeatureService).ensureLoaded().subscribe();
    http.match(`${API}/api/SchoolFeatures/my`).forEach((r) => r.flush(env([])));
    const fixture = TestBed.createComponent(component);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    settle(fixture, answers);
    return fixture;
  }

  /** Answers everything the screen asks for, and records it. An unexpected request fails the test with its address. */
  function settle(fixture: ComponentFixture<unknown>, answers: Record<string, unknown>): void {
    for (let i = 0; i < 5; i++) {
      fixture.detectChanges();
      http.match(() => true).forEach((r: TestRequest) => {
        const path = r.request.url.slice(API.length);
        asked.push(path);
        const key = Object.keys(answers).find((k) => path === k || path.startsWith(k + '?'));
        if (path === '/api/AcademicYear') r.flush(env([YEAR]));
        else if (key) r.flush(env(answers[key]));
        else throw new Error(`Asked for something that is locked or unexpected: ${path}`);
      });
    }
  }

  const el = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const cards = (f: ComponentFixture<unknown>) => Array.from(el(f).querySelectorAll('[data-card]'), (c) => c.getAttribute('data-card'));

  /** No link into a locked screen, and nothing that reads as a fault. */
  function intact(f: ComponentFixture<unknown>): void {
    const dead = Array.from(el(f).querySelectorAll('a[href]'), (a) => a.getAttribute('href')!).filter((href) => featureForUrl(href));
    expect(dead).toEqual([]);
    expect(el(f).textContent).not.toMatch(/unavailable|could not|not available|paid version/i);
    expect(el(f).querySelector('[role="alert"]')).toBeNull();
  }

  afterEach(() => clearSessions());

  const NONE = { sent: 0, delivered: 0, read: 0, failed: 0, byPurpose: [] };
  /** The WhatsApp card is never locked. */
  const NO_WHATSAPP = { sendingEnabled: true, thisMonthStart: '2026-12-01', lastMonthStart: '2026-11-01', thisMonth: NONE, lastMonth: NONE, allTime: NONE };

  it('School Admin: the head count and a note', () => {
    // the server leaves out every locked item; class teachers belong to School Setup, which is never locked, so that one alert is all that is left
    const alerts = { today: '2026-12-10', session: null, items: [{ code: 'SECTIONS_WITHOUT_CLASS_TEACHER', severity: 'ATTENTION', count: 2, amount: null }] };
    const f = render(DashboardPageComponent, 'School Admin', { '/api/Dashboard/school-admin': schoolAdminDashboard({ financeLocked: true }), '/api/Dashboard/school-admin/alerts': alerts, '/api/Dashboard/school-admin/whatsapp-usage': NO_WHATSAPP });
    expect(cards(f)).toEqual(['total-students']);
    expect(Array.from(el(f).querySelectorAll('[data-alert]'), (r) => r.getAttribute('data-alert'))).toEqual(['SECTIONS_WITHOUT_CLASS_TEACHER']);
    expect(el(f).querySelector('app-chart')).toBeNull();
    expect(el(f).querySelector('[data-plan-note]')).not.toBeNull();
    intact(f);
  });

  it('Principal: the head count and a note', () => {
    const f = render(DashboardPageComponent, 'Principal', { '/api/PrincipalDashboard/summary': PRINCIPAL });
    expect(cards(f)).toEqual(['students']);
    expect(el(f).querySelector('[data-alert]')).toBeNull();
    expect(el(f).querySelector('[data-plan-note]')).not.toBeNull();
    intact(f);
  });

  it('Accountant: a note and the receipts of recent payments', () => {
    const f = render(DashboardPageComponent, 'Accountant', { '/api/AccountantDashboard/summary': ACCOUNTANT });
    expect(cards(f)).toEqual([]);
    expect(el(f).textContent).toContain('Receipts of the last 10 payments');
    expect(el(f).querySelector('a[data-link="receipts"]')!.getAttribute('href')).toBe('/students/DPS001ST001');
    expect(el(f).querySelector('[data-plan-note]')).not.toBeNull();
    intact(f);
  });

  it('Admission Staff: a note, and nothing is asked about admissions', () => {
    const f = render(DashboardPageComponent, 'Admission Staff', {});
    expect(asked.filter((p) => p.includes('Admission'))).toEqual([]);
    expect(el(f).querySelector('[data-plan-note]')).not.toBeNull();
    intact(f);
  });

  it('Teacher: their profile, class and student count', () => {
    const f = render(DashboardPageComponent, 'Teacher', { '/api/TeacherDashboard': TEACHER });
    expect(Array.from(el(f).querySelectorAll('.stat-label'), (s) => s.textContent)).toEqual(['Total Students']);
    expect(Array.from(el(f).querySelectorAll('h3'), (h) => h.textContent)).toEqual(['Class Teacher Of']);
    intact(f);
  });

  it('Student: the profile, the ID card and a note that says nothing about plans', () => {
    const f = render(DashboardPageComponent, 'Student', { '/api/StudentDashboard': STUDENT, '/api/Student/me/id-card/preview': { frontPng: '', backPng: '' } });
    expect(el(f).querySelector('.stat')).toBeNull();
    expect(el(f).querySelectorAll('.dx-panel').length).toBe(0);
    expect(el(f).querySelector('app-student-my-id-card')).not.toBeNull();
    expect(el(f).querySelector('[data-plan-note]')!.textContent).not.toContain('plan');
    intact(f);
  });

  it('Student: My Fees is the receipts only', () => {
    const f = render(StudentMyFeesComponent, 'Student', { '/api/Student/me/fees': MY_FEES });
    expect(el(f).textContent).toContain('RCP-2026-0003');
    expect(el(f).textContent).not.toMatch(/Instalments|Balance|Overdue|earlier years/);
    intact(f);
  });

  it('Parent: the children, with no fee, attendance, notice or calendar items', () => {
    const f = render(FamilyHomeComponent, 'Guardian', { '/api/Family/children': { children: [CHILD], feeTile: { allPaid: false, totalDueNow: 500, children: [] } } });
    expect(el(f).querySelector('[data-child="S1"]')).not.toBeNull();
    expect(el(f).querySelector('[data-section="fee-tile"], [data-chip], [data-action]')).toBeNull();
    intact(f);
  });

  it('Parent: the child page offers the profile and the receipts', () => {
    const f = render(ChildDashboardComponent, 'Guardian', { '/api/Family/children': { children: [CHILD], feeTile: {} }, '/api/Family/children/S1/fees': MY_FEES }, { studentId: 'S1', tab: 'fees' });
    expect(Array.from(el(f).querySelectorAll('[data-tab-button]'), (b) => b.textContent?.trim())).toEqual(['Profile', 'Receipts']);
    expect(el(f).querySelector('[data-list="payments"]')!.textContent).toContain('RCP-2026-0003');
    expect(el(f).querySelector('[data-table="dues"], [data-field="totals"]')).toBeNull();
    intact(f);
  });

  it('School Admin on a student: readable, with no changes offered except removing transport', () => {
    const f = render(
      StudentProfileComponent,
      'School Admin',
      {
        '/api/Student/S/DPS001ST001': { studentId: 'DPS001ST001', fullName: 'Asha Verma', admissionNumber: 'A1', statusName: 'Active', loginId: null, enrollments: [], guardians: [{ guardianId: 4, fullName: 'R Verma', relationship: 'FATHER', isPrimary: true }] },
        '/api/StudentTransport/DPS001ST001': { academicYearId: 7, academicYearName: '2026-27', isClosedYear: false, assignment: { areaId: 1, areaName: 'North', areaIsActive: true } },
        '/api/StudentDocuments/DPS001ST001': { canManage: true, required: [{ documentTypeId: 1, documentTypeName: 'Birth Certificate', status: 'PENDING' }], documents: [], pendingCount: 1 },
        '/api/ParentAccounts/4': { guardianName: 'R Verma', hasAccount: true, loginId: 'P1', passwordSet: false, deliveries: [], linksInLast24Hours: 0, maxLinksPer24Hours: 3 },
        '/api/DocumentType/S': [],
      },
      { studentId: 'DPS001ST001' },
    );
    const buttons = Array.from(el(f).querySelectorAll('app-button'), (b) => b.textContent!.trim()).filter(Boolean);
    expect(buttons).toContain('Stop transport');
    expect(buttons.join('|')).not.toMatch(/Photo|Create Login|Review change|Waive|Upload|link/i);
    expect(el(f).querySelector('[role="tab"]#tab-fees')!.textContent?.trim()).toBe('Receipts');
    intact(f);
  });

  it('Accountant on a student: the receipts and nothing else is asked about fees', () => {
    const f = render(StudentFeesTabComponent, 'Accountant', { '/api/FeePayment/students/DPS001ST001': [{ paymentId: 1, receiptNumber: 'RCP-2026-0001', paymentDate: '2026-12-01T05:00:00Z', amount: 500, paymentMode: 'Cash', status: 'Active' }] }, { studentId: 'DPS001ST001' });
    expect(asked).toEqual(['/api/FeePayment/students/DPS001ST001']);
    expect(el(f).textContent).toContain('RCP-2026-0001');
    expect(Array.from(el(f).querySelectorAll('app-button'), (b) => b.textContent!.trim())).toEqual(['Receipt']);
    intact(f);
  });

  it('Super Admin: no school, so nothing is locked or asked', () => {
    clearSessions();
    seedSession({ user: makeUser({ roles: ['Super Admin'], schoolId: 'SUAD0000001' }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(FeatureService).ensureLoaded().subscribe();
    http.expectNone(`${API}/api/SchoolFeatures/my`);
    expect(TestBed.inject(FeatureService).isLocked('FEES')).toBe(false);
  });
});
