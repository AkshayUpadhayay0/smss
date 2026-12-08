# Drivers as employees: design

Status: **approved with the decisions in section 9** (8 Dec 2026); stages D1 and D2 are built, not deployed. "Today" in sections 1 to 3 means before that build.

## 0. The problem and the recommendation

A driver is a school employee, but SMSS keeps drivers in their own table. So: Add Driver has no salary, drivers are not on All Employees, the School Admin dashboard says "Drivers 0" (it counts *employees* whose designation contains "driver", and never looks at the drivers table), and a driver cannot be paid through Payroll.

**Recommendation: agreed.** One row in `tb_employees` per driver, and `tb_drivers` becomes the driver extension of that row. One refinement makes the move much smaller:

> **The employee id of a migrated driver is the existing driver id** (`DPS001DR001`). `tb_drivers.driver_id` stays the primary key and also becomes a foreign key to the employee.

Then no foreign key, login id, photo key, duty session, URL or mobile screen changes its value.

One point differs from the recommendation as written: do **not** add an employee type "Driver" (question 1).

## 1. How drivers are stored today

### 1.1 Tables

| Table | Columns that matter | Keys |
|---|---|---|
| `tb_drivers` | `driver_id` varchar(20) `{short code}DR{nnn}`, `school_id`, `full_name`, `mobile_number`, `email`, `address`, `dl_number`, `dl_valid_upto`, `vehicle_id`, `photo_path`, `status_id` | PK `driver_id`; unique `(school_id, driver_id)`; FK `(school_id, vehicle_id)` to `tb_vehicles`; unique email per school; unique licence number among **Active** drivers |
| `tb_driver_areas` | `driver_id`, `area_id`, `morning_pickup_time`, `afternoon_drop_time` | FK `(school_id, driver_id)`, FK `(school_id, area_id)`; unique `(driver_id, area_id)` |
| `tb_driver_duty_sessions` | `driver_id`, `vehicle_id` (snapshot), `started_at`, `ended_at`, `end_reason`, `tracking_token_hash` | FK `(school_id, driver_id)`; one open session per driver |
| `tb_driver_live_location` | latest fix, one row per driver | PK `driver_id`; FK `(school_id, driver_id)` |

Vehicles and areas hold **no** driver column. The link is always from the driver side. A vehicle may have several drivers.

### 1.2 Login and role
- `POST api/Drivers/{id}/create-login` makes a `tb_users` row: `user_type = 'Driver'`, `org_user_id = driver_id`, role `DRIVER` (nobody chooses it). Temporary password shown once.
- The Employee screen can never give out `DRIVER` (`RoleCodes.NeverForEmployees`), and a driver login can never get a staff role.
- A driver login is refused by `EmployeeController.GetMe` and `GetPhoto`, has no web route (`ROUTE_ROLES`), and opens the driver app on mobile.

### 1.3 Everything that depends on the driver id
| Where | Use |
|---|---|
| `DriverService`, `DriversController` (`api/Drivers`) | list, form, toggle, photo, create login; id sequence by prefix `DR` |
| `DriverDutyRepository` | finds the driver by `tb_users.org_user_id` **and** `user_type = 'Driver'`; sessions, location, Live Dashboard, scheduled buses |
| Student "My Bus" (`StudentTransportService`) | driver name, vehicle and area times of drivers on duty |
| `VehicleRepository`, `TransportAreaRepository` | which Active drivers use a vehicle or area (blocks deactivating it) |
| `PromotionRepository` | vehicles serving an area (through its Active drivers) |
| Mobile driver app | `GET api/Drivers/me`, duty start and end, location pings. Sends no id: it comes from the token |
| Private file store | photo key `{school}/drivers/{driver_id}/photo_*`, stored in `photo_path` |
| Web | Transport > Drivers, driver form, login and photo dialogs, live map |

**Document upload:** drivers have a photo only. There is no licence or ID document upload today.

**Status:** `tb_drivers.status_id` Active / Inactive. Toggling it sets the login to match and revokes refresh tokens. Reactivation is refused while the vehicle or an area is inactive.

## 2. The model

### 2.1 Proposed
| Held on `tb_employees` (single source) | Held on `tb_drivers` (extension) |
|---|---|
| name, mobile, email, address, date of birth, date of joining and leaving, designation, department, employment status, photo, row status, salary (through `tb_employee_salaries`) | licence number and validity, vehicle, areas (child table), **driver status** (may drive) |

- "Is a driver" (licence, vehicle, areas, driver app) = has a `tb_drivers` row. Dashboards and filters count drivers by the designation "Driver" (decision 1), which is protected.
- New foreign key `tb_drivers (school_id, driver_id)` to `tb_employees (school_id, employee_id)` (the unique key it needs was added by script 33).
- New drivers still get `{code}DR{nnn}` ids. The employee id column then holds `EM` and `DR` ids; the `EM` sequence filters by prefix, so they do not collide.
- **Two statuses, one rule.** Employee status says whether the person works here; driver status says whether they may drive. A driver can drive and sign in to the driver app only when the employee row is Active, the employment status does not block login, **and** the driver status is Active. Deactivating the employee also ends any open duty session and revokes the login. Deactivating on the Drivers page leaves them employed and payable. The licence unique index stays where it is.

### 2.2 The alternative: keep `tb_drivers` separate and join it into Employees and Payroll
For it: no migration of people, no need to collect date of birth or joining date, transport code untouched.

Against it:
- Salary tables have a foreign key to `tb_employees`. A driver salary needs either a second pair of tables or a "which kind of person" column, which loses the foreign key.
- Every reader of salaries needs a second branch: payroll, slips, salary register, the ledger query (it takes the name from `tb_employees`), reports, CSV exports, the dashboard.
- The same again for leave, documents, billing counts, the Employees list and its filters, and inventory recipients.
- A person who is both in staff and drivers stays two records with two logins.

It is cheaper this week and dearer with every feature after. **Not recommended.** A halfway version (an employee row plus a link column, keeping name and phone in both) was also rejected: two copies drift.

## 3. What works by itself, and what needs work

| Area | Once a driver is an employee | Work needed |
|---|---|---|
| Salary history and Payroll, slips, register, ledger, CSV | works | none beyond tests |
| Add Driver | | fields: date of birth, date of joining, optional salary and effective date (write-only, same rules as the employee form); one transaction for employee, driver, areas, salary |
| Employees list | appears | a "Drivers" filter and a Driver badge linking to the transport view |
| Dashboard Employees card | total rises | count drivers by the protected designation "Driver" (exact name, not "contains") |
| Principal "Total staff", school stats | rise by the number of active drivers | none |
| Employee import | **there is none** (the master import only adds designations and departments) | none |
| ID cards | **there are no employee ID cards** (students only) | none |
| Leave | School Admin can record it; the driver login now reaches "my leave" | decide question 4 |
| Documents | School Admin can upload from the employee page | optionally a "Driving Licence" document type; no new code |
| Login | existing logins keep working | the employee page must refuse "create login" for a driver and point to the driver action, or a staff login would break the driver app (it requires `user_type = 'Driver'`) |
| Inventory | drivers can be issued items | none |
| Class teacher, timetable | Teaching only | refuse changing a driver's type to Teaching |
| Salary visibility | School Admin and Accountant only, as for any employee | no driver response may carry salary: the Principal reads `api/Drivers`. `SchoolSalaryLeakTests` gains `DriverRequest`'s two write-only fields on purpose |

## 4. Migration: script 35, `smss-drivers-as-employees-RUN-ME.sql`

It needs script 33. Stage 6 (refunds) is script 36 (decision 5).

Before: `pg_dump -Fc` of the database and a copy of the private file store.

**What an employee row requires that a driver does not have:** date of birth, date of joining, first **and** last name, designation, department, employment status, type. The script must not invent a date of birth or a joining date. So it has a block at the top for the owner to fill in, one line per driver:

```
-- (driver_id, first_name, last_name, date_of_birth, date_of_joining)
```
Names may be left blank when `full_name` has two or more words (last word = last name). Run it once with the block empty to get the list: it names every driver needing a value, with a line to copy, and changes nothing.

Steps, in one transaction:
1. If `fk_tb_drivers_employee` exists: print **ALREADY MIGRATED** and change nothing.
2. List **every** violator, then stop and roll back if there is any:
   - a driver with no line in the block, or a missing or impossible date (birth not in the past, joining before birth);
   - a one-word name with no last name supplied;
   - an email already used by an employee of the school;
   - a mobile number that matches an existing employee of the school (probably the same person entered twice: question 6);
   - a driver id already used as an employee id.
3. For each school with drivers, add the designation "Driver" and department "Transport" if missing (matched by name).
4. Insert one employee per driver: `employee_id = driver_id`, type Non-Teaching, employment status Active (by code), row status, mobile, email, address, `photo_path`, created and updated times copied.
5. Add the foreign key. Make `tb_drivers.full_name`, `mobile_number`, `address` nullable; the new API stops writing the moved columns. They are **dropped by a later script**, after a release has run on the new model.
6. Verify, or roll back: one new employee per driver; `tb_users`, `tb_user_roles`, `tb_driver_areas`, duty sessions and live locations have identical fingerprints before and after.

**Logins and the Driver role are not touched:** same `tb_users` row, same login id (it equals the employee id), same password, `user_type = 'Driver'`, same `DRIVER` role.

Rehearsal at build time: on a scratch template, pg_dump, run once, run again (second run says ALREADY MIGRATED), plus one run with planted violators to see all of them listed.

Deploy the API build **immediately** after the script. The old build would fail to add a driver (the foreign key refuses), which is safe but visible.

## 5. Side effects

### 5.1 Subscription billing
Billable employees = row Active and employment status not blocking login; anything not "Teaching" is staff.
- **School with "include staff in billing" on:** every driver whose employee row counts adds **one billable user** on the next invoice generated after the migration. A driver merely stopped from driving (driver status Inactive, employee still Active) also counts.
- **Setting off (the default):** the amount does not change.
- Either way the Super Admin's headcount "staff" figure rises.
- Invoices already generated keep their stored counts.

Drivers who are Inactive at migration time become Inactive employee rows, so they are not billed.

### 5.2 Dashboards and reports
School Admin Employees card and Drivers line, Principal total staff, school stats: higher by the active drivers. Salary and expense figures include drivers once they are paid. Employee leave lists can include drivers.

### 5.3 What a Driver login can see afterwards
Today several features ask "which employee is this login?" and find nobody for a driver. After the change they find one.

| Feature | Today | After, unchanged code | Proposed |
|---|---|---|---|
| Staff notices (`ALL` always; `STAFF` needs an active employee and a role) | `ALL` only | **also `STAFF`** | question 3 |
| My leave, apply for own leave | refused (no employee record) | **allowed** | question 4 |
| `api/Employee/me`, employee photos | 403 | 403 (explicit check) | keep |
| Own timetable, class-teacher actions, student leave, attendance marking | nothing / 403 | nothing / 403 (not Teaching, no class) | keep, with tests |
| Salary, payroll, finance | 403 | 403 (role) | keep |

### 5.4 Authorization audit and golden role file
No controller action is added or re-gated, so **the golden role file should not change**; if it does, that is a bug. The golden file only shows who reaches the service, and the changes in 5.3 happen *inside* services, so it cannot catch them: they need their own tests. `Docs/endpoint-authorization-audit.md` gets a note under the employee leave row.

## 6. Screens

- **Add Driver** (Transport > Drivers): personal block (name split into first and last, mobile, email, address, date of birth, date of joining), licence block, vehicle and areas, and a salary block (School Admin; optional; same wording as the employee form).
- **Edit Driver:** the same, with salary shown as a link to the employee's salary history.
- **Drivers page:** unchanged list and actions (transport view). Adds "Open employee record". The Principal stays read-only and sees no salary.
- **Add Employee:** no change to adding ordinary staff. Choosing designation "Driver" shows a note: "To give this person a vehicle, areas and the driver app, add them from Transport > Drivers."
- **Edit Employee for a driver:** personal and employment fields as usual; a read-only driver panel (licence, vehicle, areas) with a link; type fixed to Non-Teaching; "Create login" replaced by the driver login action.
- **Employees page:** drivers listed, with a Driver badge and a Drivers filter.
- **Mobile:** no change.

## 7. Build plan

| Stage | Contents | Tests |
|---|---|---|
| D1 | Script 35; entities; `DriverService` creates and updates employee, driver, areas in one transaction; transport reads take the person from `tb_employees`; combined status rule; dashboard counts drivers | script on scratch (twice, violators, fingerprints); one transaction (a failed driver insert leaves no employee); cross-school isolation; duty start, live map, My Bus unchanged; deactivating either status |
| D2 | Add and Edit Driver fields and salary; Employees list badge and filter; employee page rules (login, type) | salary written once and only by School Admin; leak sweep; payroll pays a driver; login cannot become a staff login; web specs |
| D3 | The decisions on notices and leave; audit note | what a Driver login sees, per 5.3 row |
| D4 (a later release) | Script to drop the moved `tb_drivers` columns | no code reads them |

D1 and the script ship together. D2 can follow in the same deploy or the next.

## 8. Questions, with recommendations

1. **Employee type "Driver"?** The database allows only Teaching and Non-Teaching. *Recommend: no new type.* A driver is Non-Teaching with designation "Driver"; the `tb_drivers` row is what makes them a driver. A third type touches the constraint, validation, filters and billing wording for no gain.
2. **Date of birth and joining date for existing drivers:** *Recommend: you type them into the script.* The other choice is making them optional for everyone, which weakens payroll (it uses the joining date). Never placeholders.
3. **Should drivers receive STAFF notices?** *Recommend: yes*, they are staff. Say no if staff notices are meant for office and teaching staff only.
4. **Should a driver apply for leave themselves?** *Recommend: allow it on the server (it is automatic) but build no screen yet*; the School Admin records leave as now.
5. **Can one person hold the Driver login and a staff role** (say, a clerk who also drives)? *Recommend: not now.* One login, driver or staff.
6. **A driver already entered as an employee too?** *Recommend: the script stops and lists them; you deactivate the duplicate employee row (if it has no salary history) before re-running.* Merging automatically is risky.
7. **Pay for months before the migration:** payroll offers months from the joining date, so a true joining date lets you record earlier months. *Recommend: enter the true date and record only what you actually paid.*
8. **Order against stage 6:** *Recommend: drivers first* (the owner is blocked on paying them), then stage 6.

## 9. Owner decisions (8 Dec 2026)

1. No new employee type. A driver is Non-Teaching with the designation "Driver", which cannot be renamed or deactivated; dashboards and filters count drivers by it.
2. Drivers receive staff notices.
3. Drivers may apply for their own leave through the API; no screen yet.
4. Drivers are built before stage 6.
5. This migration is script 35; stage 6 (refunds) is script 36.
6. **The billing change is accepted:** drivers count as staff wherever "include staff in billing" is on (section 5.1).
7. No invented dates: the script lists every driver needing a value and refuses to run until the block is filled. The driver id is the employee id.
8. Questions 2, 5, 6 and 7 of section 8 are taken as recommended unless the owner says otherwise.

As built, beyond the design: deactivating a vehicle or area is blocked only by drivers who are still working; a driver's record can no longer be moved to another designation or to Teaching (someone who stops driving but stays is deactivated on the Drivers page).
