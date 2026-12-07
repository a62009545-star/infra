# Network Incident Analytics Hub

Enterprise web application that consolidates any number of network incident / trouble-ticket Excel exports into one master dataset and provides month, quarter, year, circle, domain, resolution, reopening, vendor, impact and RFO analytics, with an incident-level explorer and Excel/CSV/PDF reports.

**Stack:** React 19 + TypeScript, Tailwind CSS v4, Recharts, SheetJS, Supabase (Postgres + Storage + Auth), Vite.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests for parsing, de-duplication and KPI rules
npm run build      # production build in dist/
```

Without Supabase credentials the app runs fully in the browser and persists data in **IndexedDB**. That's useful for a single analyst or a demo.

## Supabase (shared, persistent storage)

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor. It creates the `nia_uploads`, `nia_incidents` (one JSONB row per Excel row) and `nia_settings` tables, the private `incident-files` storage bucket for the original workbooks, and row-level-security policies that give signed-in users access.
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Restart `npm run dev`. Users now sign in with email and password (Supabase Auth). All signed-in users share one team dataset and one set of settings.

## Modules

| Module | Highlights |
|---|---|
| Excel Upload | Multi-file XLSX/XLS upload parsed in a Web Worker; validates against the standard structure (missing columns, invalid dates and durations, duplicates within the file and against existing data, blank and duplicate headers); manual column mapping; option to skip rows already loaded; upload history with record counts, original-file download and delete (removes the file's records). |
| Network Overview | 12 KPI cards, monthly trend, SA/NSA, top circles and domains, status, data-completeness panel. |
| Monthly Analytics | Totals, open/closed, SA/NSA, average resolution, average uptime, reopened, MoM growth, highest and lowest month, circle/domain/category stacked distributions, comparison of any 2 or more months. |
| Quarterly & Yearly | Quarter/year counts, average resolution, QoQ/YoY growth, SA/NSA yearly comparison, circle and domain yearly trends. |
| Domain & Technology | Domain, domain group, technology, equipment, category, operational categorization tiers 1–3, alarm category and name, node, EMS; top-10 alarms and nodes; technology trends. |
| Circle & Region | Region → Circle → Site drill-down, SA/NSA, average resolution, reopened and service-affecting by circle, top sites, circle scorecard. |
| Resolution & SLA | Configurable delayed and critical thresholds, distribution, median/P90, longest incidents, resolution categories, resolved by, action taken, reason for delay, status and status reason, Last ETR exceedance, holdover. |
| Reopening | Reopening %, average reopen count, circle/domain/category/user breakdowns, top reopened incidents, monthly trend. |
| Vendor & Hardware | Vendor volume and resolution comparison, hardware-related incidents, equipment failure trend, recurring serial numbers. |
| Network Impact | SA vs NSA, impact by circle and domain, technology down, dark fiber, RFMS, down-link trend, NMT locations, AGG-Core, multi-section outages. |
| RFO & Closure | NOC vs Auto RFO, missing-RFO analysis, closure trend, circle comparison, field coverage. |
| Advanced Analytics | Concentration (top-3 share, HHI), IQR outliers, repeat node/site/alarm incidents, MoM and same-month YoY. |
| Data Workbench (Excel) | Spreadsheet grid, calculated columns with Excel formulas, formula sheet (COUNTIFS/SUMIFS/…), pivot tables, export with live formulas. |
| Incident Explorer | All uploaded columns, search, filters, sorting, pagination, column chooser, detail view, Excel/CSV export of the filtered rows. |
| Reports | 9 reports (Monthly, Circle, Domain, SA/NSA, Resolution, Reopened, Vendor, RFO, Complete Dataset) in Excel, CSV and PDF. Every report uses the active filters. |
| Settings & Mapping | Primary date field, date order, duration unit, how Up Time is read, thresholds, duplicate key, status classification, and the column mapping for every field. |

Global filters (date range, year, month, quarter, domain, internal/external, impact, circle, region, site, category, equipment, vendor, status, assigned group, auto/manual, service affecting, technology) apply to every analytics module and report. Most bars, table rows and KPI cards open the underlying incident list.

## Data Workbench (Excel functionality)

Open **Data Workbench (Excel)** in the sidebar to work on the consolidated upload like a spreadsheet. Uploaded values are never modified.

- **Sheet:** a virtualized grid of every row. You get original columns, mapped fields and derived columns (Analysis Date/Month, Resolution Hours, Status Class…).
  - Sort & filter per column: conditions or a values checklist.
  - Find, hide/show and resize columns.
  - Select cells with mouse or keyboard, copy with Ctrl+C. The status bar shows Count / Sum / Average / Min / Max.
- **Calculated columns:** *Insert calculated column* takes an Excel formula with table references: `[@Column]` is the current row, `[Column]` is the whole column. For example:
  - `=IF([@Resolution Hours]>4,"Delayed","Within SLA")`
  - `=COUNTIF([Node Name],[@Node Name])`
  - `=TEXT([@Actual Incident Time],"yyyy-mm")`

  It shows a live preview with error counts. Columns are saved and can reference each other.
- **Formulas:** a formula sheet of whole-column formulas, such as `=COUNTIFS([Circle],"Delhi",[Impact (SA/NSA)],"SA")`, `=AVERAGEIF(...)`, `=SUMPRODUCT(...)`, `=MAXIFS(...)` and `=COUNTUNIQUE([Site])`.
  - Formulas follow the global filters and the Sheet filters.
  - About 90 functions are supported: logical, math, statistical, *IFS, text, date and lookup. Criteria use Excel syntax (`">24"`, `"<>Closed"`, `"*fiber*"`).
- **Pivot table:** up to 3 row fields, a column field, and multiple values (Count, Count unique, Sum, Average, Min, Max, Median). Show values as % of grand or row total.
  - Click a value to drill into its incidents.
  - View as a table or a chart, save pivots, export.
- **Export:** values, or **Excel with live formulas**. Calculated columns are written as real Excel formulas (`=IF(ISBLANK(J2),…)`, `=COUNTIF($G$2:$G$3401,G2)`), so they recalculate in Excel. Hub-only functions (COUNTUNIQUE, HOURSBETWEEN, DURATIONHOURS) are exported as values.

## Data handling and calculation rules

- **Every column is preserved.** Each Excel row is stored as-is (JSON). Columns added in future files are kept automatically.
- **Duplicate headers** are kept apart as `Date`, `Date (2)`, `Last ETR Time (2)` and so on. **Blank headers** become `Column X`. Empty columns are kept.
- **Field mapping.** Each analytical field (Circle, Resolution Duration, …) reads the first non-blank value from an ordered list of source columns. This handles files that name columns differently (`Circle` vs `Circle Name`). Auto-detection runs on upload, and mappings are remembered.
- **Dates.** Excel serial dates, ISO, `DD-MM-YYYY`, `DD/MM/YY hh:mm AM`, `01-Mar-2025` and `Mar 1, 2025` are all parsed. The order of ambiguous `03/04/2025`-style dates is configurable. Dates are kept as wall-clock values, with no timezone shift.
- **Durations** (`HH:MM:SS`, `D:HH:MM:SS`, `2 days 03:00`, `1d 2h 30m`, `45 mins`, or plain numbers in a configurable unit) are converted to hours.
- **Up Time vs Resolution Duration.** These are separate metrics. If Up Time contains a restoration timestamp, uptime = Up Time − start field (configurable).
- **Blanks are never zero.** Blank and invalid values are left out of averages, and their counts are reported (Overview → Data completeness, KPI sub-labels).
- **Duplicates.** Rows that share the configurable unique key (default: Incident Number) count as one incident across all files. By default the most recently uploaded row wins, so a newer export updates the incident. The header shows total rows, unique incidents and duplicates removed.
- **Percentages.** Reopening % = reopened ÷ total incidents. SA % = SA ÷ (SA + NSA), counting only incidents with a valid SA/NSA value. MoM, QoQ and YoY growth are shown only when the previous period is non-zero.
- **Status classes** (Open / Pending / Closed) come from configurable status lists.

## Notes

- `xlsx@0.18.5` is used because the npm registry no longer receives SheetJS updates. For production, install the current build from the SheetJS CDN: `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. It fixes known prototype-pollution and ReDoS issues in 0.18.5.
- Analytics run in the browser over the de-duplicated dataset. This handles a few hundred thousand incidents comfortably. Supabase loads records in 1,000-row keyset pages.
