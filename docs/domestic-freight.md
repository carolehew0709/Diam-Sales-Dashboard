# Domestic Freight Costs

Logistics → Logistics Statistics → Domestic Freight Costs is the internal DDC annual expense report. The module and the API require Logistics Statistics access and DDC view. The external freight quotation portal uses its separate accounts and data. The International Exports and Domestic Freight Costs tabs share Logistics Statistics access. The dashboard presents published amounts in RMB with category totals, source coverage and searchable detail. Domestic freight has its own storage collection.

## Manual registration

Use **New domestic freight entry** to register the expense category, reporting year, shipment date, job number, origin, destination and RMB amount. The year, category and amount are required. The amount uses cents and accepts zero or a negative adjustment. An account needs DDC Edit to create a manual entry. Owners can edit their draft and returned entries, confirm and lock their own entry, and export their own entries under the current filters. Supervisors with DDC Edit can return confirmed entries and edit entries in their entity scope. The original account remains attached to each manual entry. The detail table shows all fields and lists up to 50 entries per page.

Annual and filtered detail totals include manual entries alongside published workbook amounts. The monthly statement table uses the original reconciled monthly figures. Manual entries have their own audit trail and use record versions when editing. Publishing a later workbook leaves manual entries available.

## Aligned workbook contract

| Category | Detail sheet | Amount | Monthly statement |
| --- | --- | --- | --- |
| Domestic installation transport | `YY年汇总` | AL | Summary D, original freight |
| Lalamove | `数据源` | AL | Summary B, amount paid |
| KYE freight | `Total` | AL | Summary C, payable amount |

Aligned details begin on row 5. The parser uses the saved numeric amount in AL exactly once, including zeros and negative adjustments. Job number (I), origin (L), destination (M) and supplied shipment date (A) support detail review. Source cell references use the physical worksheet row. Dates and financial periods remain distinct. Expense categories follow their selected workbook and reporting year. The original worksheet formatting, other charge columns, monthly detail tabs and cached pivot records are outside the annual calculation.

Monthly amounts are shown from the statement when its month sum and annual control reconcile to the aligned detail total. Months missing from the source stay blank. If a statement differs, annual expense still follows the aligned detail and the source difference is visible. The installation statement parking total is a separate reconciliation reference. The system does not allocate a source statement month or a missing shipment date to an individual row.

For the international export workbook, see [International export register intake](shipment-register-import.md).

## Private review and publication

Run the review from the checkout with the three aligned workbooks supplied in the following order. Review reports only category, totals in cents, coverage, row counts and checksums. Inspect differences against the source workbooks before authorizing publication.

```sh
npx tsx scripts/domestic-freight.ts review 2026 INSTALLATION.xlsx LALAMOVE.xlsx KYE.xlsx
```

On the dashboard server with the configured PostgreSQL environment, the administrator explicitly publishes the reviewed files and the three matching checksums. Arguments are ordered by category as in review. Publication replaces only each supplied DDC year/category, records its actor and source checksum, and is idempotent for the same workbook.

```sh
node --env-file=.env.local --import tsx scripts/domestic-freight.ts publish 2026 INSTALLATION.xlsx LALAMOVE.xlsx KYE.xlsx INSTALLATION_SHA LALAMOVE_SHA KYE_SHA
```

Manage Logistics Statistics permissions through dashboard user administration. Keep workbooks, generated previews with row details and credentials outside Git.
