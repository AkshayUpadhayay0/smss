# Student search (the student picker's endpoint, no migration)

`GET api/Student/search?q=&scope=&yearId=` (`StudentSearchController`, route literal `api/Student/search`; the literal segment wins over `StudentController`'s `{schoolId}` route). Read-only. It only FINDS students for the shared `app-student-picker`: whether a student may be left, certified, corrected or moved is still decided by the existing check of each page when the action runs (nothing was moved or duplicated).

| Rule | |
|---|---|
| School | from the token only (`User.GetSchoolId()`); there is no school parameter. Every statement filters students, enrolments, years, sections and classes by that school id |
| Roles | School Admin and Principal only (`User.CanPromoteStudents()`): the same roles as `/promotion`, `/student-leaving`, `/section-change` and `/transfer-certificates` in `ROUTE_ROLES`. Everyone else: 403 before the service is called |
| `q` | trimmed; 2 to 100 characters, otherwise 400. Matches the student name (first, middle and last name joined) or the admission number, case-insensitive, contains-match. `%`, `_` and `\` in the text are escaped and the pattern is a parameter: no string-built SQL |
| `scope` | allow-list, exact text, anything else 400: `LIVE`, `LEFT`, `PROMOTION_OUTCOME` |
| `yearId` | required for `PROMOTION_OUTCOME` (400 without); must be a year of the caller's school (another school's, or an unknown id, is 404); ignored for the other scopes |
| Result | at most 20 rows, ordered by name: `studentId`, `name`, `admissionNumber`, `className`, `sectionName`, `label`, `yearName`. No guardian data, phone, address, e-mail, date of birth or any other personal field |

## Scopes
- **LIVE**: a live enrolment in the school's CURRENT year, by the one shared live-enrolment rule (`LiveEnrolment.Sql`: Active enrolment, outcome not LEFT / TRANSFERRED_OUT). Used by Record a leaving and Change section. Label "Enrolled".
- **LEFT**: students whose latest enrolment with outcome LEFT, TRANSFERRED_OUT or PASSED_OUT. Used by Correct a leaving and Issue a certificate. Label: the outcome in words.
- **PROMOTION_OUTCOME**: enrolments of `yearId` that carry a recorded outcome (PROMOTED, REPEATED, PASSED_OUT, LEFT, TRANSFERRED_OUT). Used by Correct a promotion with its "Promoted from" year. Label: the outcome in words.

## Pages (web)
| Page | Picker scope |
|---|---|
| Promotion > Correct a promotion | `PROMOTION_OUTCOME` with the chosen "Promoted from" year (the picked student is reset when that year changes) |
| Student leaving > Record a leaving | `LIVE` |
| Student leaving > Correct a leaving | `LEFT` |
| Change section | `LIVE` |
| Transfer certificates > Issue a certificate | `LEFT` |

The id the pages send to their existing APIs is exactly the id that used to be typed.

## Query plan
The search is a contains-match (`ILIKE '%x%'`), which no B-tree index can serve; it scans the school's students (`idx_tb_students_school_id`). Real data (`smss-db`, 355 students, 180 in the largest school): 0.8 ms. A synthetic school of 20,000 students: 23 ms. No index was added (a `pg_trgm` GIN index would only be worth it for schools far above 20,000 students).

## Tests
`StudentSearchTests` (backend): minimum length and trimming, bad scope, LIKE wildcard escaping and an injection attempt, name and admission-number matching, each scope, the year ownership check, the 20-row cap and ordering, cross-school isolation in every scope, exact field list, role allow/deny. Web: `student-picker.component.spec.ts` (combobox behaviour), `student-search.service.spec.ts` and one block per page.
