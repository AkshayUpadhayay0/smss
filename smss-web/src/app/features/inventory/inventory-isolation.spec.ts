import { ROLES, ROUTE_ROLES, canAccess } from '../../core/config/route-roles';
import { NAV_ITEMS, searchNav, visibleNav } from '../../layouts/main-layout/nav.config';
import { PRE_INVENTORY_GOLDEN } from './testing/pre-inventory-golden';

/** The role combinations the golden snapshot was captured for. */
const ROLE_SETS: Record<string, string[]> = {
  ...Object.fromEntries(Object.values(ROLES).filter((r) => r !== ROLES.STORE_KEEPER).map((r) => [r, [r]])),
  'Test Role': ['Test Role'],
  '(none)': [],
  'Principal+Teacher': [ROLES.PRINCIPAL, ROLES.TEACHER],
};

const INVENTORY_ROUTES = ['/inventory', '/inventory/items', '/inventory/add-stock', '/inventory/adjustments', '/inventory/issues', '/inventory/suppliers', '/inventory/guide'];
const isInventory = (route: string) => route === '/inventory' || route.startsWith('/inventory/');
/** Pages added after Inventory, on purpose, by other modules. The frozen golden predates them, so they are set aside here (never added to the golden). */
const ADDED_AFTER_INVENTORY = ['/employees/staff-logins', '/students/student-logins', '/students/guardian-logins', '/family', '/family/children/:studentId', '/family/notices', '/family/calendar', '/family/account', '/family/account/change-password', '/school-setup/notifications', '/school-setup/academic-setup', '/student-documents', '/parent-details', '/duplicate-parents', '/promotion', '/promotion/pending', '/transfer-certificates', '/student-leaving', '/section-change', '/fee-setup/late-fee', '/fee-reports/late-fee', '/schools/:schoolId/whatsapp', '/finance/reports', '/finance/payroll', '/finance/expenses', '/finance/income', '/finance/vehicle-earnings', '/finance/transactions', '/finance/cash-book', '/feature-locked', '/school-registrations', '/student-directory', '/student-directory/:studentId', '/transport/student-buses'];
/** Top-level menu items that are not part of the frozen golden: Inventory itself and the later flat Promotion item (School Admin and Principal). */
const AFTER_INVENTORY_ITEMS = ['Inventory', 'Promotion', 'Student Leaving', 'Change Section', 'Transfer Certificates', 'Finance', 'Registration Requests'];
/** Stage 7a, on purpose: a parent no longer opens the staff Calendar, My Notices and School Profile pages (they have the parent shell: /family/calendar, /family/notices); the frozen golden for the Guardian is read without them. */
const PARENT_MOVED_ROUTES = ['/calendar', '/notices/my', '/school-profile'];
const PARENT_MOVED_LABELS = ['Calendar', 'My Notices', 'School Profile', 'School profile'];
/** On purpose, later: School Profile is open to the School Admin and the Principal only (it was open to every school role), so the frozen golden of every other role is read without it. */
const KEEPS_SCHOOL_PROFILE = [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, 'Principal+Teacher'];
const lostProfile = (name: string) => !KEEPS_SCHOOL_PROFILE.includes(name);
/** On purpose, later: Admission Staff are employees with a login, so they got My Leave (the frozen golden of that role predates it). */
const GAINED_MY_LEAVE = [ROLES.ADMISSION_STAFF];
const gainedLeave = (name: string) => GAINED_MY_LEAVE.includes(name as never);
/** On purpose, 20-23 Dec 2026: Admission Staff may also use Add Existing Student and Import Students (their lone flat Admissions item became a Students group of three) and the Employees screens (a new Employees group, listed before Students). */
const GAINED_ONBOARDING = ['/students/onboard-existing', '/students/import', '/employees', '/employees/new', '/employees/:employeeId', '/employees/:employeeId/edit'];
const gainedOnboarding = (name: string) => name === ROLES.ADMISSION_STAFF;
const STAFF_EMPLOYEES_GROUP = { label: 'Employees', route: null, children: ['All Employees|/employees', 'Add Employee|/employees/new'] };
const STAFF_STUDENTS_GROUP = { label: 'Students', route: null, children: ['Admissions|/admissions', 'Add Existing Student|/students/onboard-existing', 'Import Students|/students/import'] };
const withOnboarding = <T extends { label: string }>(name: string, items: T[]): unknown[] => (gainedOnboarding(name) ? items.flatMap((i): unknown[] => (i.label === 'Admissions' ? [STAFF_EMPLOYEES_GROUP, STAFF_STUDENTS_GROUP] : [i])) : items);
const movedRoutes = (name: string) => [...(name === ROLES.GUARDIAN ? PARENT_MOVED_ROUTES : []), ...(lostProfile(name) ? ['/school-profile'] : [])];
const movedLabels = (name: string) => [...(name === ROLES.GUARDIAN ? PARENT_MOVED_LABELS : []), ...(lostProfile(name) ? ['School Profile', 'School profile'] : [])];
const forGuardian = <T extends { route: string | null; label: string }>(name: string, items: T[]) => items.filter((i) => !movedRoutes(name).includes(i.route ?? '') && !movedLabels(name).includes(i.label));
/** A group that exists for a role only because of a later page (the Accountant's Fee Setup holds just the read-only Late Fee): set aside like the page itself. */
const onlyLater = (i: ReturnType<typeof visibleNav>[number]) => !!i.children?.length && i.children.every((c) => ADDED_AFTER_INVENTORY.includes(c.route ?? ''));
/** The Students group shows a single item flat. Where only one of its children predates Inventory (Admissions, for the Principal and Admission Staff), it is read as that flat item again. */
const asBefore = (items: ReturnType<typeof visibleNav>): ReturnType<typeof visibleNav> =>
  items.map((i) => {
    const old = i.children?.filter((c) => !ADDED_AFTER_INVENTORY.includes(c.route));
    return i.label === 'Students' && old?.length === 1 ? { label: old[0].label, icon: i.icon, route: old[0].route } : i;
  });
const shape = (items: ReturnType<typeof visibleNav>) => asBefore(items).map((i) => ({ label: i.label, route: i.route ?? null, children: i.children?.filter((c) => !ADDED_AFTER_INVENTORY.includes(c.route ?? '')).map((c) => `${c.label}|${c.route}`) ?? null }));

describe('Inventory leaves every other role exactly as it was', () => {
  it('the golden snapshot covers every pre-existing role', () => {
    expect(Object.keys(PRE_INVENTORY_GOLDEN).sort()).toEqual(Object.keys(ROLE_SETS).sort());
    expect(Object.keys(PRE_INVENTORY_GOLDEN).length).toBeGreaterThanOrEqual(12);
  });

  for (const [name, roles] of Object.entries(ROLE_SETS)) {
    describe(name, () => {
      const golden = PRE_INVENTORY_GOLDEN[name];

      it('sees the same menu, apart from the new Inventory group', () => {
        expect(shape(visibleNav(roles, true).filter((i) => !AFTER_INVENTORY_ITEMS.includes(i.label) && !onlyLater(i) && !(gainedLeave(name) && i.label === 'My Leave')))).toEqual(withOnboarding(name, forGuardian(name, golden.menu as { route: string | null; label: string }[])));
        expect(asBefore(visibleNav(roles, false)).filter((i) => !AFTER_INVENTORY_ITEMS.includes(i.label) && !onlyLater(i)).map((i) => i.label)).toEqual(golden.menuNoEmployeeRecord.filter((l: string) => !movedLabels(name).includes(l)).flatMap((l: string) => (gainedOnboarding(name) && l === 'Admissions' ? ['Employees', 'Students'] : [l])));
      });

      it('can open exactly the same routes, apart from the /inventory ones', () => {
        const now = Object.keys(ROUTE_ROLES).filter((p) => !isInventory(p) && !ADDED_AFTER_INVENTORY.includes(p) && !(gainedLeave(name) && p === '/leave/my') && canAccess(p, roles)).sort();
        expect(now.filter((r) => !(gainedOnboarding(name) && GAINED_ONBOARDING.includes(r)))).toEqual(golden.routes.filter((r: string) => !movedRoutes(name).includes(r)));
      });

      it('gets Inventory only if it is School Admin, Principal (read-only) or Store Keeper', () => {
        const inventoryRoles = [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL];
        const gets = roles.some((r) => inventoryRoles.includes(r as never));
        expect(visibleNav(roles).some((i) => i.label === 'Inventory')).toBe(gets);
        expect(INVENTORY_ROUTES.filter((r) => canAccess(r, roles)).length > 0).toBe(gets);
      });
    });
  }

  it('the new Inventory pages are the only additions to ROUTE_ROLES', () => {
    const before = new Set(Object.values(PRE_INVENTORY_GOLDEN).flatMap((g) => g.routes));
    const added = Object.keys(ROUTE_ROLES).filter((p) => isInventory(p)).sort();
    expect(added).toEqual([...INVENTORY_ROUTES].sort());
    for (const p of added) expect(before.has(p)).toBe(false);
  });

  it('the top-bar search offers no Inventory page to a role that has no Inventory access', () => {
    for (const roles of [[ROLES.TEACHER], [ROLES.ACCOUNTANT], [ROLES.STUDENT], [ROLES.GUARDIAN], [ROLES.ADMISSION_STAFF], [ROLES.SUPER_ADMIN], [ROLES.DRIVER]]) {
      expect(searchNav('inventory', roles).length + searchNav('stock', roles).length + searchNav('suppliers', roles).length).toBe(0);
    }
  });
});

describe('Inventory access by role', () => {
  const labelsOf = (roles: string[]) => visibleNav(roles).find((i) => i.label === 'Inventory')?.children?.map((c) => c.label);

  it('School Admin and Store Keeper get all seven tabs and can open every page', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER]) {
      expect(labelsOf([role])).toEqual(['Dashboard', 'Items / Categories', 'Add Stock', 'Adjustments', 'Issue / Return', 'Suppliers', 'Guide']);
      for (const r of INVENTORY_ROUTES) expect([r, canAccess(r, [role])]).toEqual([r, true]);
    }
  });

  it('the Principal gets Dashboard and Items only, with no write screen at all', () => {
    expect(labelsOf([ROLES.PRINCIPAL])).toEqual(['Dashboard', 'Items / Categories']);
    for (const r of ['/inventory', '/inventory/items']) expect(canAccess(r, [ROLES.PRINCIPAL])).toBe(true);
    for (const r of INVENTORY_ROUTES.slice(2)) expect([r, canAccess(r, [ROLES.PRINCIPAL])]).toEqual([r, false]);
  });

  it('nobody else can open any Inventory page', () => {
    for (const role of [ROLES.TEACHER, ROLES.ACCOUNTANT, ROLES.ADMISSION_STAFF, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN, ROLES.DRIVER, 'Test Role']) {
      for (const r of INVENTORY_ROUTES) expect([r, role, canAccess(r, [role])]).toEqual([r, role, false]);
    }
  });

  it('a Store Keeper reaches the dashboard, change-password, Inventory and the four shared employee pages (Calendar, My Notices, My Leave, My Profile), nothing else', () => {
    const open = Object.keys(ROUTE_ROLES).filter((p) => canAccess(p, [ROLES.STORE_KEEPER])).sort();
    expect(open).toEqual(['/change-password', '/dashboard', '/feature-locked', '/calendar', '/notices/my', '/leave/my', '/my-profile', ...INVENTORY_ROUTES].sort());
    expect(visibleNav([ROLES.STORE_KEEPER]).map((i) => i.label)).toEqual(['Dashboard', 'Inventory', 'Calendar', 'My Notices', 'My Leave']);
    // a Store Keeper login is an employee; without an employee record My Leave is hidden, like for every other role
    expect(visibleNav([ROLES.STORE_KEEPER], false).map((i) => i.label)).toEqual(['Dashboard', 'Inventory', 'Calendar', 'My Notices']);
  });

  it('adding the Store Keeper to Calendar, My Notices, My Leave and My Profile changed nobody else: each page is open to exactly the roles the golden snapshot says', () => {
    const sharedPages = ['/calendar', '/notices/my', '/leave/my', '/my-profile'];
    for (const route of sharedPages) {
      const before = [
        ...Object.entries(PRE_INVENTORY_GOLDEN).filter(([, g]) => g.routes.includes(route)).map(([name]) => name).filter((name) => !(name === ROLES.GUARDIAN && PARENT_MOVED_ROUTES.includes(route))),
        ...(route === '/leave/my' ? GAINED_MY_LEAVE : []),
      ].sort();
      const now = Object.entries(ROLE_SETS).filter(([, roles]) => canAccess(route, roles)).map(([name]) => name).sort();
      expect([route, now]).toEqual([route, before]);
      expect([route, canAccess(route, [ROLES.STORE_KEEPER])]).toEqual([route, true]);
    }
  });

  it('the Store Keeper still has no Fees, Students, Employees, Leave-approval, Homework, Notice-publishing or Attendance page', () => {
    for (const route of ['/fee-dashboard', '/students', '/employees', '/leave/requests', '/leave/students', '/homework', '/notices', '/attendance/mark', '/school-setup/classes', '/admissions', '/school-profile', '/timetable/my']) {
      expect([route, canAccess(route, [ROLES.STORE_KEEPER])]).toEqual([route, false]);
    }
  });

  it('every sidebar link of the Inventory group has a ROUTE_ROLES entry', () => {
    const group = NAV_ITEMS.find((i) => i.label === 'Inventory');
    expect(group?.children?.map((c) => c.route)).toEqual(INVENTORY_ROUTES);
    for (const c of group!.children!) expect(c.route in ROUTE_ROLES).toBe(true);
  });
});
