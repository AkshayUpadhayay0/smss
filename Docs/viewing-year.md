# The viewing year (web, no migration)

One "viewing year" for the whole web app, chosen in the header (`core/services/year-context.service.ts`). It only decides which academic year reports, lists and dashboards LOOK at. It never changes the school's current year and never decides where data is entered.

- **Who:** School Admin, Principal, Accountant get the selector (every year the school has, labelled Current / Closed / Upcoming / Past). Teacher, Student, Guardian and the other roles do not: their pages work as before (the server's current year).
- **Default and storage:** the choice is stored in `sessionStorage` (`smss.viewingYear`) as the marker `current` (follows the school's current flag, so when an admin moves it everyone who did not pick explicitly follows) or as a year id (an explicit pick). Picking the year that is currently current stores the marker. A stored id that no longer exists, or an invalid value, falls back to current. It survives a page reload in the tab and starts again at `current` at every new sign-in (`AuthService.loginEpoch`).
- **Header chip:** whenever the viewed year is not the current one a highlighted chip says so, with "Back to current".
- **API:** every call still carries its own explicit `academicYearId` query parameter (the server validates it against the token's school, another school's year is a 404). Nothing is sent as a header.
- **Pages that follow it (own picker removed):** School Admin / Principal / Accountant dashboards, Fee Dashboard, Class-wise Fee Report, Section Fee Status, Student list, Report Schemes list, Attendance Report, Admissions list (the server is asked for that year's applications, with the explicit id), Section list (class teachers: read-only banner and disabled assignment in a non-current year). Helpers: `followViewingYear`, `syncYearControl` (`core/utils/follow-viewing-year.ts`). A page falls back to its old default when the years cannot be loaded.
- **Data-entry pages (act on the CURRENT year; `<app-viewing-year-banner />` says so when the header differs):** Mark Attendance, adding Homework and class tests, Admissions (list, detail, new application), Add Existing Student, Import Students.
- **Classes, Sections and Import Masters** (since 3 Dec 2026): follow the viewing year. They list what the viewed year offers (with an "All classes / All sections of the school" checkbox), show the shared empty state with Copy from previous year when it offers none, and ADD into the viewed year (a closed year, or no year, switches Add off). Unlike the data-entry pages above they write to the viewed year, not the current one.
- **Academic Setup and Timetable** (since 3 Dec 2026): their own year pickers are gone; they set up the year chosen in the top bar (a closed year is read-only) and reload when it changes.
- **Fee structures** (since 3 Dec 2026): the list shows the viewed year only (empty state with Copy from previous year); a new structure is for the viewed year, blocked when that year is closed.
- **Class-Subject Mapping** (`/school-setup/class-subjects`, since 2 Dec 2026): follows the viewing year, sends its id on every call (the API has no default), shows the year on the page and reloads when the selector changes. It edits the viewed year, not the current one.
- **Keep their own explicit year controls:** Promotion, Year copy, Academic Years, scheme creation.
- **Stay by date or student-wide:** cash and receipts (by date); payments (cross-year, see `Docs/earlier-years-dues.md`).
- **Homework and class-test lists** (since 4 Dec 2026): no year filter of their own; they list the viewed year and each row shows its year. Add always writes to the CURRENT year; editing a row keeps that row's year. A Teacher has no selector, so their lists show the current year.
- **Roles without the selector** (a Teacher on the Attendance Report, Admission Staff on the Admissions list) keep the server's current year / every year, exactly as before.
- **Mobile:** nothing changed. The app has no year picker for any role that has a selector (the School Admin home reads one dashboard endpoint; the teacher marks screens pass the year the server gives them).

## School profile counts

The School profile follows the viewing year: students enrolled in it, classes and sections offered in it (the labels name the year). Employees are all active employees.
