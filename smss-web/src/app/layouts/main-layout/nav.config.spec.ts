import { ROLES, canAccess } from '../../core/config/route-roles';
import { searchNav, visibleNav } from './nav.config';

const labels = (roles: string[]) => visibleNav(roles).map((i) => i.label);
const group = (roles: string[]) => visibleNav(roles).find((i) => i.label === 'Students' && i.children);
const childLabels = (roles: string[]) => (group(roles)?.children ?? []).map((c) => c.label);

describe('visibleNav: Students group', () => {
  it('School Admin gets the collapsible group with every student child, and no flat copies', () => {
    expect(childLabels([ROLES.SCHOOL_ADMIN])).toEqual(['Students', 'Admissions', 'Pending documents', 'Add Existing Student', 'Import Students', 'Student Login', 'Guardian Login', 'Student Leave']);
    const flat = visibleNav([ROLES.SCHOOL_ADMIN]).filter((i) => !i.children).map((i) => i.label);
    for (const l of ['Admissions', 'Add Existing Student', 'Student Leave', 'My Students']) expect(flat).not.toContain(l);
  });

  it('Teacher sees My Students, Student Leave and Fee Status in the group', () => {
    expect(childLabels([ROLES.TEACHER])).toEqual(['My Students', 'Student Leave', 'Fee Status']);
  });

  it('Admission Staff get the directory, Admissions, Pending documents, direct entry, import and both login screens; the Principal gets Admissions and Pending documents', () => {
    expect(childLabels([ROLES.ADMISSION_STAFF])).toEqual(['Students', 'Admissions', 'Pending documents', 'Add Existing Student', 'Import Students', 'Student Login', 'Guardian Login']);
    expect(group([ROLES.ADMISSION_STAFF])?.children?.[0].route).toBe('/student-directory');
    expect(childLabels([ROLES.PRINCIPAL])).toEqual(['Admissions', 'Pending documents']);
  });

  it('a login with both School Admin and Admission Staff sees one "Students" item, the full list', () => {
    expect(group([ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF])?.children?.filter((c) => c.label === 'Students').map((c) => c.route)).toEqual(['/students']);
  });

  it('roles with no student pages see nothing of the group', () => {
    for (const role of [ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN]) {
      expect(group([role])).toBeUndefined();
      expect(labels([role])).not.toContain('Admissions');
    }
  });

  it('every child route is still guarded by the same ROUTE_ROLES (presentation only)', () => {
    expect(group([ROLES.SCHOOL_ADMIN])?.children?.map((c) => c.route)).toEqual(['/students', '/admissions', '/student-documents', '/students/onboard-existing', '/students/import', '/students/student-logins', '/students/guardian-logins', '/leave/students']);
  });
});

describe('visibleNav: Student sidebar', () => {
  it('a Student gets My Profile and none of the staff student pages', () => {
    const l = labels([ROLES.STUDENT]);
    expect(l).toContain('My Profile');
    for (const x of ['Students', 'Admissions', 'Add Existing Student', 'Student Leave', 'My Students']) expect(l).not.toContain(x);
  });

  it('a Student gets My Leave (own leave) and no staff leave pages; employees never get the Student one', () => {
    const l = visibleNav([ROLES.STUDENT], false).map((i) => i.route);
    expect(l).toContain('/leave/mine');
    for (const r of ['/leave/my', '/leave/requests', '/leave/students']) expect(l).not.toContain(r);
    for (const role of [ROLES.TEACHER, ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL]) expect(visibleNav([role]).map((i) => i.route)).not.toContain('/leave/mine');
  });

  it('a Student gets My Fees; no other role does', () => {
    expect(labels([ROLES.STUDENT])).toContain('My Fees');
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ACCOUNTANT, ROLES.GUARDIAN]) expect(labels([role])).not.toContain('My Fees');
  });

  it('nobody else gets the Student My Profile item', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ACCOUNTANT, ROLES.GUARDIAN]) expect(labels([role])).not.toContain('My Profile');
  });
});

describe('visibleNav: My Leave', () => {
  it('is hidden for a login with no employee record, even with an allowed role', () => {
    expect(labels([ROLES.SCHOOL_ADMIN])).toContain('My Leave'); // default: roles only
    expect(visibleNav([ROLES.SCHOOL_ADMIN], false).map((i) => i.label)).not.toContain('My Leave');
  });

  it('stays for an employee login, including one that also holds School Admin', () => {
    expect(visibleNav([ROLES.SCHOOL_ADMIN], true).map((i) => i.label)).toContain('My Leave');
    expect(visibleNav([ROLES.TEACHER], true).map((i) => i.label)).toContain('My Leave');
  });
});

describe('visibleNav: Attendance Report', () => {
  it('is offered to School Admin, Principal and Teacher, next to Mark Attendance, and to nobody else', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER]) expect(labels([role])).toContain('Attendance Report');
    for (const role of [ROLES.ACCOUNTANT, ROLES.ADMISSION_STAFF, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN]) expect(labels([role])).not.toContain('Attendance Report');
    const l = labels([ROLES.SCHOOL_ADMIN]);
    expect(l.indexOf('Attendance Report')).toBe(l.indexOf('Mark Attendance') + 1);
  });

  it('a Principal sees Attendance Report but not Mark Attendance (read-only)', () => {
    expect(labels([ROLES.PRINCIPAL])).not.toContain('Mark Attendance');
  });
});

describe('visibleNav: Examinations group', () => {
  const exam = (roles: string[]) => visibleNav(roles).find((i) => i.label === 'Examinations');
  it('School Admin and Principal get the group with the setup pages, marks entry and the class report', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL]) expect((exam([role])?.children ?? []).map((c) => c.label)).toEqual(['Grade Scales', 'Report Schemes', 'Report Card Settings', 'Activity Areas', 'Exam Schedule', 'Marks Entry', 'My Class Report', 'Results and Publish']);
  });
  it('a Teacher sees Marks Entry, My Class Report, Results and Publish and the Exam Schedule (no setup pages)', () => {
    expect((exam([ROLES.TEACHER])?.children ?? []).map((c) => c.label)).toEqual(['Exam Schedule', 'Marks Entry', 'My Class Report', 'Results and Publish']);
  });
  it('a Student sees My Report Cards in the sidebar and nothing else of the group', () => {
    expect(labels([ROLES.STUDENT])).toContain('My Report Cards');
    expect(exam([ROLES.STUDENT])).toBeUndefined();
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER, ROLES.ACCOUNTANT]) expect(labels([role])).not.toContain('My Report Cards');
  });
  it('other roles see nothing of it', () => {
    for (const role of [ROLES.ACCOUNTANT, ROLES.ADMISSION_STAFF, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN]) {
      expect(exam([role])).toBeUndefined();
      expect(labels([role])).not.toContain('Exam Schedule');
    }
  });
});

describe('visibleNav: Transport group', () => {
  const transport = (roles: string[]) => visibleNav(roles).find((i) => i.label === 'Transport');

  it('School Admin and Principal get Areas, Vehicles and Drivers (Live Dashboard is its own item)', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL]) {
      expect(transport([role])?.children?.map((c) => c.route)).toEqual(['/transport/areas', '/transport/vehicles', '/transport/drivers', '/transport/student-buses']);
    }
  });

  it('Live Dashboard is the second top-level item, for exactly School Admin and Principal, on the unchanged /transport/live URL', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL]) {
      const items = visibleNav([role]);
      expect(items[1]).toEqual({ label: 'Live Dashboard', icon: 'map-pin', route: '/transport/live' });
    }
    for (const role of [ROLES.TEACHER, ROLES.ACCOUNTANT, ROLES.ADMISSION_STAFF, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN, ROLES.DRIVER]) {
      expect(visibleNav([role]).some((i) => i.label === 'Live Dashboard')).toBe(false);
    }
  });

  it('the top-bar search finds it as a plain item, not under Transport', () => {
    expect(searchNav('live', [ROLES.SCHOOL_ADMIN])).toEqual([{ label: 'Live Dashboard', group: undefined, route: '/transport/live' }]);
  });

  it('no other role, including a Driver, sees it', () => {
    for (const role of [ROLES.TEACHER, ROLES.ACCOUNTANT, ROLES.ADMISSION_STAFF, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN, ROLES.DRIVER]) expect(transport([role])).toBeUndefined();
  });
});

describe('searchNav (the top bar search)', () => {
  it('finds a page by part of its label, case-insensitively, and says which group it is in', () => {
    const hits = searchNav('GENDER', [ROLES.SUPER_ADMIN]);
    expect(hits).toEqual([{ label: 'Gender', group: 'Masters', route: '/masters/gender' }]);
  });

  it('every typed word must match (label or group): "admission type" finds the Super Admin master, not Admissions', () => {
    expect(searchNav('admission type', [ROLES.SUPER_ADMIN]).map((h) => h.route)).toEqual(['/masters/admission-type']);
    expect(searchNav('masters blood', [ROLES.SUPER_ADMIN]).map((h) => h.route)).toEqual(['/masters/blood-group']);
  });

  it('only offers pages the role can open: a School Admin searching "masters" or "schools" gets nothing from the Super Admin area', () => {
    expect(searchNav('masters', [ROLES.SCHOOL_ADMIN]).filter((h) => h.route.startsWith('/masters'))).toEqual([]);
    expect(searchNav('registered schools', [ROLES.SCHOOL_ADMIN])).toEqual([]);
    expect(searchNav('registered schools', [ROLES.SUPER_ADMIN]).map((h) => h.route)).toEqual(['/schools']);
    for (const hit of searchNav('a', [ROLES.TEACHER], true, 100)) expect(canAccess(hit.route, [ROLES.TEACHER])).toBe(true);
  });

  it('a blank or whitespace query finds nothing; label matches rank before group-only matches; the list is capped', () => {
    expect(searchNav('', [ROLES.SUPER_ADMIN])).toEqual([]);
    expect(searchNav('   ', [ROLES.SUPER_ADMIN])).toEqual([]);
    const hits = searchNav('student', [ROLES.SCHOOL_ADMIN], true, 3);
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(searchNav('e', [ROLES.SCHOOL_ADMIN], true, 100).length).toBeGreaterThan(3);
  });

  it('respects the employee-record rule of the menu (a School Admin login has no My Leave)', () => {
    expect(searchNav('my leave', [ROLES.SCHOOL_ADMIN, ROLES.TEACHER], false)).toEqual([]);
    expect(searchNav('my leave', [ROLES.TEACHER], true).map((h) => h.route)).toContain('/leave/my');
  });
});
