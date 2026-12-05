# Screens after the read restriction (commit e8b5800), checked 5 Dec 2026

**How it was checked**

- Screen-to-endpoint lists come from a script that follows the code of each page (web) and screen (mobile). It reads code, so it lists every call a component *can* make, including ones it makes only for another role.
- Every read (GET) was then called over HTTP as that role against a scratch database with a seeded school. This is an API call, **not a click-through**: no screen was opened in a browser or on a device.
- Writes (POST / PUT / DELETE) were **not** called. e8b5800 changed only reads. For writes the evidence is the automated tests only.
- Principal, Accountant, Admission Staff and Store Keeper have no mobile screens (the app shows "unsupported").
- "Unit test" says whether the page has its own spec (mocked server). It says nothing about which calls that spec covers. The mobile suite renders no screens at all (it tests logic and API modules), so every mobile row says "no screen test": for those the live API call above is the only check of the reads.

**Columns**

- *Answered*: returned 200.
- *No sample data*: 400 or 404 because the scratch school has no such record or the filler parameter did not fit. Not a role refusal, but not proof of a working read either.
- *Refused (403)*: in the component code but refused to this role. None is a restricted route except where marked, and every unmarked one answers as it did before e8b5800.
- **[restricted]**: one of the routes e8b5800 narrowed.

## Teacher

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/school-profile` | Works | SchoolRegistration/me<br>SchoolRegistration/me/stats | - | SchoolRegistration/schools/{}<br>SchoolRegistration/schools/{}/stats<br>WhatsAppSender/me | POST SchoolRegistration/me/logo<br>POST SchoolRegistration/me/logo/remove<br>PUT SchoolRegistration/me | yes |
| web | `/my-students` | Works | Student/my-class<br>Student/{}/photo **[restricted]** | - | - | - | yes |
| web | `/my-students/:studentId` | Works | DocumentType/{}<br>Student/my-class/{}<br>Student/{}/photo **[restricted]**<br>StudentDocuments/{} | - | FeePayment/concessions<br>FeePayment/students/{}<br>FeePayment/{}/receipt<br>LateFee/rule<br>ParentAccounts/{}<br>SectionChanges/history<br>Student/{}/{} **[restricted]**<br>StudentDocuments/{}/{}/download<br>StudentFee/{}<br>StudentFee/{}/fee-dues<br>StudentFee/{}/fee-items<br>StudentIdCard/student/{}<br>StudentTransport/{}<br>TaxType<br>TransportAreas | DELETE StudentFee/{}/concessions/{}<br>POST FeePayment/students/{}<br>POST FeePayment/{}/void<br>POST LateFee/preview/{}<br>POST ParentAccounts/{}/resend<br>POST ParentAccounts/{}/reset<br>POST PasswordReset<br>POST Student/{}/{}/create-login<br>POST Student/{}/{}/photo<br>POST Student/{}/{}/photo/remove<br>POST StudentDocuments/{}/upload<br>POST StudentDocuments/{}/waive<br>POST StudentDocuments/{}/{}/void<br>POST StudentTransport/{}/remove<br>PUT StudentFee/{}/fee-items/{}<br>PUT StudentFee/{}/structure<br>PUT StudentTransport/{} | yes |
| web | `/calendar` | Works | SchoolEvent<br>SchoolEvent/categories<br>SchoolEvent/upcoming | - | - | DELETE SchoolEvent/{}<br>POST SchoolEvent<br>PUT SchoolEvent/{} | yes |
| web | `/attendance/mark` | Works | Attendance/my-sections<br>Attendance/section/{} | - | - | POST Attendance/submit | yes |
| web | `/attendance/report` | Works | Attendance/report/monthly<br>Attendance/report/monthly/pdf<br>Attendance/report/options | - | - | - | yes |
| web | `/homework` | Works | AcademicYear<br>Homework/my<br>Sections<br>Timetable/my | Homework/attachment/{} | Homework<br>Timetable/lookups | DELETE Homework/{}<br>POST Homework<br>POST Homework/{}/attachment<br>POST Homework/{}/attachment/remove<br>PUT Homework/{} | yes |
| web | `/assessments` | Works | AcademicYear<br>Assessment/my<br>Assessment/roster<br>Assessment/types<br>Sections<br>Timetable/my | Assessment/{} | Assessment<br>Timetable/lookups | DELETE Assessment/{}<br>POST Assessment<br>PUT Assessment/{} | yes |
| web | `/notices/my` | Works | Notice/my<br>Notice/unread-count<br>Notice/{} | - | - | - | yes |
| web | `/leave/my` | Works | EmployeeLeave/my<br>LeaveType | - | - | POST EmployeeLeave<br>POST EmployeeLeave/{}/cancel<br>POST StudentLeave<br>POST StudentLeave/my | yes |
| web | `/leave/students` | Works | Attendance/my-sections<br>Attendance/section/{}<br>LeaveType<br>StudentLeave | - | - | POST EmployeeLeave<br>POST StudentLeave<br>POST StudentLeave/my<br>POST StudentLeave/{}/cancel<br>PUT StudentLeave/{}/decide | yes |
| web | `/timetable/my` | Works | Timetable/my | - | - | - | yes |
| web | `/my-profile` | Works | Employee/me | - | - | - | yes |
| web | `/examinations/schedule` | Works | ReportSchedule | - | - | PUT ReportSchedule | yes |
| web | `/examinations/marks` | Works | ReportMarks/context<br>ReportMarks/grid<br>ReportMarks/template | - | - | POST ReportMarks/accept<br>POST ReportMarks/reopen<br>POST ReportMarks/submit<br>POST ReportMarks/upload<br>PUT ReportMarks/grid<br>PUT ReportMarks/remarks | yes |
| web | `/examinations/class-report` | Works | ReportClass/activity-grades<br>ReportClass/attendance<br>ReportClass/completeness<br>ReportClass/term-students<br>ReportClass/year-students<br>ReportMarks/context | - | - | POST ReportClass/lock<br>POST ReportClass/unlock<br>PUT ReportClass/activity-grades<br>PUT ReportClass/term-students<br>PUT ReportClass/year-students | yes |
| web | `/examinations/results` | Works | ReportMarks/context<br>ReportResult/draft-pdf<br>ReportResult/preview<br>ReportResult/publications | ReportResult/publications/{}<br>ReportResult/publications/{}/cards/{}/pdf | - | POST ReportResult/publish | yes |
| web | `/fee-status` | Works | Attendance/my-sections<br>Fee/section-status<br>Fee/section-status/months | - | - | - | yes |
| web | `dashboard` | Works | Student/{}/photo **[restricted]**<br>TeacherDashboard | - | - | - | yes |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>SchoolRegistration/me/brand | - | Onboarding/status<br>superadmin/enquiries/summary | - | none beside the page |
| mobile | `(teacher)/(tabs)/attendance` | Works | Attendance/my-sections | - | - | - | no screen test |
| mobile | `(teacher)/(tabs)/homework` | Works | Homework/my<br>TeacherDashboard<br>Timetable/my | Homework/attachment/{} | - | DELETE Homework/{}<br>POST Homework<br>POST Homework/{}/attachment<br>PUT Homework/{} | no screen test |
| mobile | `(teacher)/(tabs)/index` | Works | Attendance/my-sections<br>StudentLeave<br>TeacherDashboard<br>Timetable/my | - | - | POST Device/register<br>POST Device/unregister | no screen test |
| mobile | `(teacher)/(tabs)/leave` | Works | StudentLeave | - | - | PUT StudentLeave/{}/decide | no screen test |
| mobile | `(teacher)/(tabs)/marks` | Works | Assessment/roster<br>Assessment/types<br>TeacherDashboard<br>Timetable/my | - | - | POST Assessment | no screen test |
| mobile | `(teacher)/mark-attendance/[sectionId]` | Works | Attendance/section/{} | - | - | POST Attendance/submit | no screen test |

## Principal

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/school-profile` | Works | SchoolRegistration/me<br>SchoolRegistration/me/stats<br>WhatsAppSender/me | - | SchoolRegistration/schools/{}<br>SchoolRegistration/schools/{}/stats | POST SchoolRegistration/me/logo<br>POST SchoolRegistration/me/logo/remove<br>PUT SchoolRegistration/me | yes |
| web | `/student-documents` | Works | DocumentType/{}<br>StudentDocuments/pending<br>StudentDocuments/{} | StudentDocuments/{}/{}/download | - | POST StudentDocuments/{}/upload<br>POST StudentDocuments/{}/waive<br>POST StudentDocuments/{}/{}/void | yes |
| web | `/parent-details` | Works | Guardians/incomplete<br>Guardians/{}<br>Sections | - | ParentAccounts/bulk/preview | POST Guardians/bulk-whatsapp<br>POST ParentAccounts/bulk/create<br>PUT Guardians/{} | yes |
| web | `/promotion` | Works | AcademicYear<br>Classes<br>Promotion/corrections/check<br>Promotion/pending<br>Sections | - | - | POST Promotion/corrections<br>POST Promotion/execute<br>POST Promotion/preview | yes |
| web | `/promotion/pending` | Works | Promotion/pending | - | - | - | yes |
| web | `/transfer-certificates` | Works | TransferCertificates<br>TransferCertificates/check | TransferCertificates/{}/pdf | - | POST TransferCertificates/issue<br>POST TransferCertificates/{}/void | yes |
| web | `/student-leaving` | Works | StudentLeaving/check<br>StudentLeaving/correction/check<br>StudentLeaving/leavers | - | - | POST StudentLeaving/correction<br>POST StudentLeaving/record | yes |
| web | `/section-change` | Works | SectionChanges/check<br>SectionChanges/history | - | - | POST SectionChanges | yes |
| web | `/duplicate-parents` | Works | Guardians/duplicates | - | - | POST Guardians/merge<br>POST Guardians/merge/preview | yes |
| web | `/admissions` | Works | AcademicYear<br>Admission/{}<br>Sections<br>StudentFee/preview **[restricted]** | - | - | POST Admission/{}/{}/cancel<br>POST Admission/{}/{}/confirm<br>POST Admission/{}/{}/reject<br>POST Student/{}/{}/photo | yes |
| web | `/admissions/new` | Works | AcademicYear<br>Classes<br>Guardians/siblings<br>Sections | Admission/{}/{} | - | POST Admission/{}/submit<br>PUT Admission/{}/{} | yes |
| web | `/admissions/:admissionId` | Works | DocumentType/{}<br>ParentAccounts/{}<br>Sections<br>StudentFee/preview **[restricted]** | Admission/{}/{}<br>Admission/{}/{}/documents<br>Admission/{}/{}/documents/{}/download | - | DELETE Admission/{}/{}/documents/{}<br>POST Admission/{}/{}/cancel<br>POST Admission/{}/{}/confirm<br>POST Admission/{}/{}/documents<br>POST Admission/{}/{}/reject<br>POST ParentAccounts/{}/resend<br>POST ParentAccounts/{}/reset<br>POST Student/{}/{}/photo | none beside the page |
| web | `/admissions/:admissionId/edit` | Works | AcademicYear<br>Classes<br>Guardians/siblings<br>Sections | Admission/{}/{} | - | POST Admission/{}/submit<br>PUT Admission/{}/{} | yes |
| web | `/calendar` | Works | SchoolEvent<br>SchoolEvent/categories<br>SchoolEvent/upcoming | - | - | DELETE SchoolEvent/{}<br>POST SchoolEvent<br>PUT SchoolEvent/{} | yes |
| web | `/attendance/report` | Works | Attendance/report/options | Attendance/report/monthly<br>Attendance/report/monthly/pdf | - | - | yes |
| web | `/notices` | Works | Notice<br>Notice/unread-count | - | - | DELETE Notice/{}<br>POST Notice<br>PUT Notice/{} | yes |
| web | `/notices/my` | Works | Notice/my<br>Notice/unread-count<br>Notice/{} | - | - | - | yes |
| web | `/leave/my` | Works | EmployeeLeave/my<br>LeaveType | - | - | POST EmployeeLeave<br>POST EmployeeLeave/{}/cancel<br>POST StudentLeave<br>POST StudentLeave/my | yes |
| web | `/leave/requests` | Works | EmployeeLeave<br>LeaveType | - | Employee | POST EmployeeLeave<br>POST EmployeeLeave/{}/cancel<br>POST StudentLeave<br>POST StudentLeave/my<br>PUT EmployeeLeave/{}/decide | yes |
| web | `/my-profile` | Works | Employee/me | - | - | - | yes |
| web | `/examinations/grade-scales` | Works | GradeScale<br>GradeScale/presets | GradeScale/{} | - | DELETE GradeScale/{}<br>POST GradeScale<br>POST GradeScale/from-preset<br>PUT GradeScale/{} | none beside the page |
| web | `/examinations/schemes` | Works | ReportScheme | - | - | DELETE ReportScheme/{}<br>POST ReportScheme/{}/clone | yes |
| web | `/examinations/schemes/:schemeId` | Works | AcademicYear<br>ClassSubjects<br>Classes<br>GradeScale<br>ReportScheme/templates<br>ReportScheme/{} | - | - | POST ReportScheme<br>PUT ReportScheme/{}<br>PUT ReportScheme/{}/classes<br>PUT ReportScheme/{}/matrix<br>PUT ReportScheme/{}/skills<br>PUT ReportScheme/{}/subjects<br>PUT ReportScheme/{}/terms | none beside the page |
| web | `/examinations/report-card-settings` | Works | ReportCardSettings | - | - | POST ReportCardSettings/preview<br>POST ReportCardSettings/signature<br>POST ReportCardSettings/signature/remove<br>PUT ReportCardSettings<br>PUT ReportCardSettings/scheme-design | yes |
| web | `/examinations/activity-areas` | Works | GradeScale<br>ReportActivityArea | - | - | DELETE ReportActivityArea/{}<br>POST ReportActivityArea<br>POST ReportActivityArea/starter<br>PUT ReportActivityArea/{} | none beside the page |
| web | `/examinations/schedule` | Works | ReportSchedule | - | - | PUT ReportSchedule | yes |
| web | `/examinations/marks` | Works | ReportMarks/context<br>ReportMarks/grid | - | ReportMarks/template | POST ReportMarks/accept<br>POST ReportMarks/reopen<br>POST ReportMarks/submit<br>POST ReportMarks/upload<br>PUT ReportMarks/grid<br>PUT ReportMarks/remarks | yes |
| web | `/examinations/class-report` | Works | ReportClass/activity-grades<br>ReportClass/attendance<br>ReportClass/completeness<br>ReportClass/term-students<br>ReportClass/year-students<br>ReportMarks/context | - | - | POST ReportClass/lock<br>POST ReportClass/unlock<br>PUT ReportClass/activity-grades<br>PUT ReportClass/term-students<br>PUT ReportClass/year-students | yes |
| web | `/examinations/results` | Works | ReportMarks/context<br>ReportResult/publications | ReportResult/draft-pdf<br>ReportResult/preview<br>ReportResult/publications/{}<br>ReportResult/publications/{}/cards/{}/pdf | - | POST ReportResult/publish | yes |
| web | `/transport/live` | Works | Transport/live | - | - | - | yes |
| web | `/transport/areas` | Works | TransportAreas | - | - | POST TransportAreas<br>POST TransportAreas/{}/toggle-status<br>PUT TransportAreas/{} | none beside the page |
| web | `/transport/vehicles` | Works | Vehicles<br>Vehicles/lookups | - | - | POST Vehicles<br>POST Vehicles/{}/toggle-status<br>PUT Vehicles/{} | none beside the page |
| web | `/transport/drivers` | Works | Drivers<br>Drivers/lookups | Drivers/{} | - | POST Drivers<br>POST Drivers/{}/create-login<br>POST Drivers/{}/photo<br>POST Drivers/{}/photo/remove<br>POST Drivers/{}/toggle-status<br>PUT Drivers/{} | none beside the page |
| web | `/fee-dashboard` | Works | AcademicYear<br>Classes<br>FeeDashboard<br>Sections | - | - | - | yes |
| web | `/fee-reports/class` | Works | AcademicYear<br>Classes<br>FeeReports/class/{}<br>Sections | - | - | - | yes |
| web | `/fee-reports/concessions-given` | Works | FeeReports/concessions-given | - | - | - | yes |
| web | `/fee-reports/late-fee` | Works | Classes<br>LateFee/report | - | - | - | yes |
| web | `/inventory` | Works | InventoryDashboard/summary | - | - | - | yes |
| web | `/inventory/items` | Works | InventoryCategory<br>InventoryItem<br>InventoryLookup/units | InventoryStockMovement | - | POST InventoryCategory<br>POST InventoryCategory/{}/toggle-status<br>POST InventoryItem<br>POST InventoryItem/{}/photo<br>POST InventoryItem/{}/photo/remove<br>POST InventoryItem/{}/toggle-status<br>PUT InventoryCategory/{}<br>PUT InventoryItem/{} | yes |
| web | `dashboard` | Works | PrincipalDashboard/summary<br>Promotion/pending | - | - | - | yes |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>Onboarding/status<br>SchoolRegistration/me/brand | - | superadmin/enquiries/summary | - | none beside the page |

## Accountant

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/school-profile` | Works | SchoolRegistration/me<br>SchoolRegistration/me/stats | - | SchoolRegistration/schools/{}<br>SchoolRegistration/schools/{}/stats<br>WhatsAppSender/me | POST SchoolRegistration/me/logo<br>POST SchoolRegistration/me/logo/remove<br>PUT SchoolRegistration/me | yes |
| web | `/students/:studentId` | Works | DocumentType/{}<br>FeePayment/concessions<br>FeePayment/students/{}<br>LateFee/rule<br>Student/{}/{} **[restricted]**<br>StudentFee/{}<br>StudentFee/{}/fee-dues<br>StudentFee/{}/fee-items<br>TaxType | FeePayment/{}/receipt | ParentAccounts/{}<br>SectionChanges/history<br>Student/my-class/{}<br>StudentDocuments/{}<br>StudentDocuments/{}/{}/download<br>StudentIdCard/student/{}<br>StudentTransport/{}<br>TransportAreas | DELETE StudentFee/{}/concessions/{}<br>POST FeePayment/students/{}<br>POST FeePayment/{}/void<br>POST LateFee/preview/{}<br>POST ParentAccounts/{}/resend<br>POST ParentAccounts/{}/reset<br>POST PasswordReset<br>POST Student/{}/{}/create-login<br>POST Student/{}/{}/photo<br>POST Student/{}/{}/photo/remove<br>POST StudentDocuments/{}/upload<br>POST StudentDocuments/{}/waive<br>POST StudentDocuments/{}/{}/void<br>POST StudentTransport/{}/remove<br>PUT StudentFee/{}/fee-items/{}<br>PUT StudentFee/{}/structure<br>PUT StudentTransport/{} | yes |
| web | `/fee-setup/late-fee` | Works | LateFee/rule | - | - | DELETE LateFee/rule/versions/{}<br>POST LateFee/rule/preview<br>PUT LateFee/rule | yes |
| web | `/calendar` | Works | SchoolEvent<br>SchoolEvent/categories<br>SchoolEvent/upcoming | - | - | DELETE SchoolEvent/{}<br>POST SchoolEvent<br>PUT SchoolEvent/{} | yes |
| web | `/notices/my` | Works | Notice/my<br>Notice/unread-count<br>Notice/{} | - | - | - | yes |
| web | `/leave/my` | Works | EmployeeLeave/my<br>LeaveType | - | - | POST EmployeeLeave<br>POST EmployeeLeave/{}/cancel<br>POST StudentLeave<br>POST StudentLeave/my | yes |
| web | `/my-profile` | Works | Employee/me | - | - | - | yes |
| web | `/fee-dashboard` | Works | AcademicYear<br>Classes<br>FeeDashboard<br>Sections | - | - | - | yes |
| web | `/fee-reports/class` | Works | AcademicYear<br>Classes<br>FeeReports/class/{}<br>Sections | - | - | - | yes |
| web | `/fee-reports/concessions-given` | Works | FeeReports/concessions-given | - | - | - | yes |
| web | `/fee-reports/late-fee` | Works | Classes<br>LateFee/report | - | - | - | yes |
| web | `dashboard` | Works | AccountantDashboard/summary | - | - | - | yes |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>Onboarding/status<br>SchoolRegistration/me/brand | - | superadmin/enquiries/summary | - | none beside the page |

## Admission Staff

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/school-profile` | Works | SchoolRegistration/me<br>SchoolRegistration/me/stats | - | SchoolRegistration/schools/{}<br>SchoolRegistration/schools/{}/stats<br>WhatsAppSender/me | POST SchoolRegistration/me/logo<br>POST SchoolRegistration/me/logo/remove<br>PUT SchoolRegistration/me | yes |
| web | `/student-documents` | Works | DocumentType/{}<br>StudentDocuments/pending<br>StudentDocuments/{} | StudentDocuments/{}/{}/download | - | POST StudentDocuments/{}/upload<br>POST StudentDocuments/{}/waive<br>POST StudentDocuments/{}/{}/void | yes |
| web | `/parent-details` | Works | Guardians/incomplete<br>Guardians/{}<br>Sections | - | ParentAccounts/bulk/preview | POST Guardians/bulk-whatsapp<br>POST ParentAccounts/bulk/create<br>PUT Guardians/{} | yes |
| web | `/admissions` | Works | AcademicYear<br>Admission/{}<br>Sections<br>StudentFee/preview **[restricted]** | - | - | POST Admission/{}/{}/cancel<br>POST Admission/{}/{}/confirm<br>POST Admission/{}/{}/reject<br>POST Student/{}/{}/photo | yes |
| web | `/admissions/new` | Works | AcademicYear<br>Classes<br>Guardians/siblings<br>Sections | Admission/{}/{} | - | POST Admission/{}/submit<br>PUT Admission/{}/{} | yes |
| web | `/admissions/:admissionId` | Works | DocumentType/{}<br>ParentAccounts/{}<br>Sections<br>StudentFee/preview **[restricted]** | Admission/{}/{}<br>Admission/{}/{}/documents<br>Admission/{}/{}/documents/{}/download | - | DELETE Admission/{}/{}/documents/{}<br>POST Admission/{}/{}/cancel<br>POST Admission/{}/{}/confirm<br>POST Admission/{}/{}/documents<br>POST Admission/{}/{}/reject<br>POST ParentAccounts/{}/resend<br>POST ParentAccounts/{}/reset<br>POST Student/{}/{}/photo | none beside the page |
| web | `/admissions/:admissionId/edit` | Works | AcademicYear<br>Classes<br>Guardians/siblings<br>Sections | Admission/{}/{} | - | POST Admission/{}/submit<br>PUT Admission/{}/{} | yes |
| web | `/calendar` | Works | SchoolEvent<br>SchoolEvent/categories<br>SchoolEvent/upcoming | - | - | DELETE SchoolEvent/{}<br>POST SchoolEvent<br>PUT SchoolEvent/{} | yes |
| web | `/notices/my` | Works | Notice/my<br>Notice/unread-count<br>Notice/{} | - | - | - | yes |
| web | `/my-profile` | Works | Employee/me | - | - | - | yes |
| web | `dashboard` | Works | AdmissionDashboard/summary | - | - | - | yes |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>SchoolRegistration/me/brand | - | Onboarding/status<br>superadmin/enquiries/summary | - | none beside the page |

## Store Keeper

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/calendar` | Works | SchoolEvent<br>SchoolEvent/categories<br>SchoolEvent/upcoming | - | - | DELETE SchoolEvent/{}<br>POST SchoolEvent<br>PUT SchoolEvent/{} | yes |
| web | `/notices/my` | Works | Notice/my<br>Notice/unread-count<br>Notice/{} | - | - | - | yes |
| web | `/leave/my` | Works | EmployeeLeave/my<br>LeaveType | - | - | POST EmployeeLeave<br>POST EmployeeLeave/{}/cancel<br>POST StudentLeave<br>POST StudentLeave/my | yes |
| web | `/my-profile` | Works | Employee/me | - | - | - | yes |
| web | `/inventory` | Works | InventoryDashboard/summary | - | - | - | yes |
| web | `/inventory/items` | Works | InventoryCategory<br>InventoryItem<br>InventoryLookup/units | InventoryStockMovement | - | POST InventoryCategory<br>POST InventoryCategory/{}/toggle-status<br>POST InventoryItem<br>POST InventoryItem/{}/photo<br>POST InventoryItem/{}/photo/remove<br>POST InventoryItem/{}/toggle-status<br>PUT InventoryCategory/{}<br>PUT InventoryItem/{} | yes |
| web | `/inventory/add-stock` | Works | InventoryItem<br>InventoryStockIn<br>InventorySupplier | - | - | POST InventoryStockIn<br>POST InventoryStockIn/{}/void | yes |
| web | `/inventory/adjustments` | Works | InventoryItem<br>InventoryLookup/adjustment-reasons<br>InventoryStockAdjustment | - | - | POST InventoryStockAdjustment | none beside the page |
| web | `/inventory/issues` | Works | InventoryIssue<br>InventoryItem | InventoryIssue/{}<br>InventoryLookup/recipients | - | POST InventoryIssue<br>POST InventoryIssue/{}/return<br>POST InventoryIssue/{}/void | none beside the page |
| web | `/inventory/suppliers` | Works | InventorySupplier | - | - | POST InventorySupplier<br>POST InventorySupplier/{}/toggle-status<br>PUT InventorySupplier/{} | none beside the page |
| web | `/inventory/guide` | No reads | - | - | - | - | none beside the page |
| web | `dashboard` | No reads | - | - | - | - | none |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>SchoolRegistration/me/brand | - | Onboarding/status<br>superadmin/enquiries/summary | - | none beside the page |

## Student

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/school-profile` | Works | SchoolRegistration/me<br>SchoolRegistration/me/stats | - | SchoolRegistration/schools/{}<br>SchoolRegistration/schools/{}/stats<br>WhatsAppSender/me | POST SchoolRegistration/me/logo<br>POST SchoolRegistration/me/logo/remove<br>PUT SchoolRegistration/me | yes |
| web | `/calendar` | Works | SchoolEvent<br>SchoolEvent/categories<br>SchoolEvent/upcoming | - | - | DELETE SchoolEvent/{}<br>POST SchoolEvent<br>PUT SchoolEvent/{} | yes |
| web | `/homework/my` | Works | Homework/student/my | Homework/attachment/{} | - | - | yes |
| web | `/assessments/my` | Works | Assessment/student/my | - | - | - | yes |
| web | `/notices/my` | Works | Notice/my<br>Notice/unread-count<br>Notice/{} | - | - | - | yes |
| web | `/leave/mine` | Works | LeaveType<br>StudentLeave/my | - | - | POST EmployeeLeave<br>POST StudentLeave<br>POST StudentLeave/my<br>POST StudentLeave/my/{}/cancel | yes |
| web | `/my-student-profile` | Works | LeaveType<br>Student/me<br>Student/me/fees<br>Student/me/id-card<br>Student/{}/photo **[restricted]**<br>StudentDashboard<br>StudentLeave/my | - | - | POST EmployeeLeave<br>POST StudentLeave<br>POST StudentLeave/my<br>POST StudentLeave/my/{}/cancel | yes |
| web | `/my-fees` | Works | Student/me/fees | - | - | - | none beside the page |
| web | `/my-report-cards` | Works | Student/me/report-cards | Student/me/report-cards/{}<br>Student/me/report-cards/{}/pdf | - | - | yes |
| web | `dashboard` | Works | Student/me/id-card<br>Student/me/id-card/preview<br>Student/{}/photo **[restricted]**<br>StudentDashboard | - | - | - | yes |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>SchoolRegistration/me/brand | - | Onboarding/status<br>superadmin/enquiries/summary | - | none beside the page |
| mobile | `(student)/attendance` | Works | Attendance/student/my<br>Student/me/year<br>StudentDashboard | - | - | - | no screen test |
| mobile | `(student)/bus` | Works | Student/me/year<br>Transport/my-bus | - | - | - | no screen test |
| mobile | `(student)/(tabs)/homework` | Works | Homework/student/my<br>Student/me/year<br>StudentDashboard | Homework/attachment/{} | - | - | no screen test |
| mobile | `(student)/(tabs)/index` | Works | Homework/student/my<br>Notice/unread-count<br>Student/me/year<br>StudentDashboard<br>Transport/my-bus | - | - | POST Device/register<br>POST Device/unregister | no screen test |
| mobile | `(student)/(tabs)/marks` | Works | Assessment/student/my<br>Student/me/year | - | - | - | no screen test |
| mobile | `(student)/(tabs)/notices` | Works | Notice/my | - | - | - | no screen test |
| mobile | `(student)/(tabs)/timetable` | Works | Student/me/year<br>StudentDashboard<br>Timetable/student/my | - | - | - | no screen test |
| mobile | `(student)/notice/[id]` | Works | Notice/{} | - | - | - | no screen test |

## Guardian

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `/family` | Works | Family/children | - | - | - | yes |
| web | `/family/children/:studentId` | Works | Family/children<br>Family/children/{}/attendance<br>Family/children/{}/exam-schedule<br>Family/children/{}/fees<br>Family/children/{}/homework<br>Family/children/{}/leave<br>Family/children/{}/profile<br>Family/children/{}/report-cards<br>Family/children/{}/timetable | Family/children/{}/receipts/{}<br>Family/children/{}/report-cards/{}/pdf | - | - | yes |
| web | `/family/notices` | Works | Family/calendar<br>Family/notices<br>Family/notices/unread-count<br>Family/notices/{} | - | - | - | yes |
| web | `/family/calendar` | Works | Family/calendar<br>Family/notices<br>Family/notices/unread-count<br>Family/notices/{} | - | - | - | yes |
| web | `/family/account` | Works | Family/calendar<br>Family/notices<br>Family/notices/unread-count<br>Family/notices/{} | - | - | - | yes |
| web | `/family/account/change-password` | Not exercised | - | - | Onboarding/status | - | yes |
| web | `shell` | Works | Family/notices/unread-count | - | - | - | none beside the page |
| mobile | `(family)/change-password` | No reads | - | - | - | POST Device/register<br>POST Device/unregister | no screen test |
| mobile | `(family)/(tabs)/account` | No reads | - | - | - | POST Device/register<br>POST Device/unregister | no screen test |
| mobile | `(family)/(tabs)/calendar` | Works | Family/calendar | - | - | - | no screen test |
| mobile | `(family)/(tabs)/index` | Works | Family/children<br>Family/notices/unread-count | - | - | - | no screen test |
| mobile | `(family)/(tabs)/notices` | Works | Family/notices<br>Family/notices/{} | - | - | - | no screen test |
| mobile | `(family)/(tabs)/_layout` | Works | Family/notices/unread-count | - | - | - | no screen test |
| mobile | `(family)/child/[studentId]` | Works | Family/children<br>Family/children/{}/attendance<br>Family/children/{}/exam-schedule<br>Family/children/{}/fees<br>Family/children/{}/homework<br>Family/children/{}/leave<br>Family/children/{}/profile<br>Family/children/{}/report-cards<br>Family/children/{}/timetable | Family/children/{}/receipts/{} | - | - | no screen test |

## Driver

| App | Screen | Result | Answered | No sample data | Refused (403) | Writes (not called) | Unit test |
|---|---|---|---|---|---|---|---|
| web | `dashboard` | No reads | - | - | - | - | none |
| web | `shell` | Works | AcademicYear<br>Notice/my<br>Notice/unread-count<br>SchoolRegistration/me/brand | - | Onboarding/status<br>superadmin/enquiries/summary | - | none beside the page |
| mobile | `(driver)/index` | Works | Drivers/me | - | - | POST Device/register<br>POST Device/unregister<br>POST DriverDuty/end<br>POST DriverDuty/start | no screen test |
