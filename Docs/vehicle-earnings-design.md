# Design: vehicle earnings report (30 Dec 2026). V1, V2 and V3 built.

A school wants to see, per bus and per month, what it earns and what it costs.

## Agreed
1. Show fees billed and fees collected; profit is worked out on **collected**.
2. Driver salary is part of a bus's cost.
3. **School Admin and Accountant** only (it reveals driver salaries).
4. Shared costs appear on their own **"Not assigned to a vehicle"** line, never split.

## The report

| Column | Meaning |
|---|---|
| Students | Students on this bus in that month |
| Billed | Transport dues falling due in the month (after concessions) |
| Collected | Transport money received in the month (by payment date, as the cash book counts it), less its share of refunds |
| Expenses | Active expenses dated in the month and marked for this bus |
| Driver salary | Active salary payments **for** that month, of this bus's drivers |
| Profit | Collected − Expenses − Driver salary |

Not counted: late fees, tax, voided entries. One month, or a whole academic year with a month-by-month table. Excel export. Clicking a bus lists its students, expenses and drivers.

A collected amount can include arrears from earlier months, so Collected can be higher than Billed.

## What has to be added (script 45, and script 46 for parts 2 and 3)

### 1. Which bus a student uses
New table `tb_student_transport_vehicles`: assignment, vehicle, from date. A change of bus adds a row, so earlier months keep the old bus. Money follows the bus the student was on when the due fell due.

- Filled automatically (a database trigger) when exactly one bus serves the area through its Active drivers. Otherwise the School Admin picks it on Transport > Student Buses.
- A first bus counts from the day transport started; a change of bus counts from today.
- Existing assignments are filled the same way, from their start date. The rest show as "Not set" on the Student Buses screen, where a bus can be set for a whole area at once.
- The fee generator is not changed: no amount or due changes.

### 2. Which bus an expense was for
- `tb_school_expenses.vehicle_id`, optional.
- `tb_finance_categories.is_transport`: the school ticks its transport categories (Fuel, Repairs, Bus rent and so on). Without this, the "Not assigned" line would also collect electricity and stationery.
- The vehicle of an **existing** expense can be set or corrected (the Edit dialog, both roles, any month), so past months can be fixed. Amount, date, mode and category stay locked. A voided entry can't be changed.
- The vehicle fields and the transport mark are shown only when the school's Transport feature is open. Their endpoints sit under Finance only: they return and change nothing but the school's own labels.

### 3. Which bus a salary belongs to
`tb_salary_payments.vehicle_id`, copied from the driver when the salary is recorded, so moving a driver does not rewrite past months. Payments made before the script get the driver's current bus, which may be wrong for a driver who has moved. No screen changes a payment's bus: voiding it and marking it paid again takes the driver's bus of that day.

## The "Not assigned to a vehicle" line
Transport dues and money of students with no bus (including a transport fee billed from a class fee structure), expenses in a transport category with no vehicle, and salaries of drivers with no bus.

## Rules
- Endpoints under `api/SchoolFinance` (the only place salary data may come from). Needs both the Transport and Finance features unlocked.
- School Admin and Accountant; everyone else gets 403.
- Attendants and helpers are not drivers, so their salary is not included. Possible later addition.

## As built (V3)
- Finance > Vehicle Earnings. `GET api/SchoolFinance/reports/vehicle-earnings` (`view=month&month=&year=` or `view=academic&academicYearId=`) and `/details?vehicleId=` (none = the "Not assigned" line).
- A month is whole calendar months; an academic year is every month it touches.
- "Students" on a bus in a month: those on it at the end of the month, or on their last day of transport in it. The year counts each student once.
- A refund takes from transport the same share of it that transport was of the whole receipt (tax and late fee included in the whole).
- Every Active vehicle is listed, and a retired one when it has figures.
- The export is CSV (opens in Excel), like the other finance exports.

## Stages
Each on scratch first, committed separately, with a stop for your approval.

| Stage | Content | Main tests |
|---|---|---|
| V1 | Script 45, bus on the student assignment, backfill, screen for students without a bus | Dues identical before and after; bus change keeps earlier months; another school's vehicle refused |
| V2 | Vehicle and transport categories on expenses, vehicle on salary payments | Money fields stay locked; voided entries excluded; salary leak tests still pass |
| V3 | Report API, screen, Excel export | Totals equal the cash book's transport money and expenses; roles; feature lock; two schools never mix |
