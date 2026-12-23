# Domestic Freight Costs

Logistics → Logistics Statistics → Domestic Freight Costs is the internal DDC annual expense report. The module and the API require Logistics Statistics access and DDC view. The external freight quotation portal uses its separate accounts and data. The International Exports and Domestic Freight Costs tabs share Logistics Statistics access. The dashboard presents published amounts in RMB with category totals, a linked reporting year/month filter and searchable detail. Domestic freight has its own storage collection.

## Manual registration

Use **New domestic freight entry** to register the expense category, reporting year, shipment date, job number, origin, destination and RMB amount. The year, category and amount are required. Optional fields are Dongsheng volume (m³) or KYE chargeable weight (kg). Manual entries use the shipment month within the reporting year. Missing or out-of-year dates stay in the annual view. Personal Excel exports apply the same filters and retain the original numeric measurements. The amount uses cents and accepts zero or a negative adjustment. An account needs DDC Edit to create a manual entry. Operators may edit drafts and returned entries, submit them for review, and export their own entries under the current filters. Submission locks the entry. A supervisor with DDC publish rights can approve, edit and approve, or return it with a note. The owner remains responsible for resubmission. Editing an approved amount requires fresh approval. The original account remains attached to each manual entry. The detail table shows all fields and lists up to 50 entries per page.

Annual and filtered detail totals include approved manual entries alongside published workbook amounts. The monthly statement table uses the original reconciled monthly figures. Manual entries have their own audit trail and use record versions when editing. Publishing a later workbook leaves manual entries available.

## Aligned workbook contract

| Category | Detail sheet | Amount | Monthly statement |
| --- | --- | --- | --- |
| Dongsheng (installation) | `YY年汇总` | AL | Summary D, original freight |
| Lalamove | `数据源` | AL | Summary B, amount paid |
| KYE freight | `Total` | AL | Summary C, payable amount |

Aligned details begin on row 5. The parser uses the saved numeric amount in AL exactly once, including zeros and negative adjustments. Job number (I), origin (L), destination (M) and supplied shipment date (A) support detail review. Source cell references use the physical worksheet row. Dates and financial periods remain distinct. Expense categories follow their selected workbook and reporting year. Dongsheng uses AA (Cubic in m³) and KYE uses AE (chargeable weight in kg) from the aligned sheet. Missing measurements remain empty. Totals are formatted to two decimals after summing. Monthly tabs validate billing periods only. They never add to annual amounts or replace aligned measurements.

The monthly table totals available statement values only and leaves an entirely missing month blank. Cards and the ledger always follow AL. Billing months for Dongsheng and KYE require the Summary counts and each ordered monthly sheet amount to reconcile to the aligned rows and monthly controls. Dongsheng AL can include the same row’s separate parking charge. In that case show the original monthly statement, retain the difference for review and never add parking again. Other unreconciled annual differences suppress statement values. For ordered Lalamove details, every intermediate cumulative statement boundary must be unique and the final total must agree. Unverified blocks remain annual only. No shipping date is inferred.

For the international export workbook, see [International export register intake](shipment-register-import.md).

## Private review and publication

Run the review from the checkout with the three aligned workbooks supplied in the following order. Review reports only category, totals in cents, coverage, row counts and checksums. Inspect differences against the source workbooks before authorizing publication.

```sh
npx tsx scripts/domestic-freight.ts review 2026 INSTALLATION.xlsx LALAMOVE.xlsx KYE.xlsx
```

On the dashboard server with the configured PostgreSQL environment, the administrator explicitly publishes the reviewed files and the three matching checksums. Arguments are ordered by category as in review. Publication replaces only each supplied DDC year/category, records its actor and source checksum, and is idempotent for the same workbook. A reviewed re-publication of an identical workbook may fill missing billing months and measurements once, after matching every original row and existing value.

```sh
node --env-file=.env.local --import tsx scripts/domestic-freight.ts publish 2026 INSTALLATION.xlsx LALAMOVE.xlsx KYE.xlsx INSTALLATION_SHA LALAMOVE_SHA KYE_SHA
```

Manage Logistics Statistics permissions through dashboard user administration. Keep workbooks, generated previews with row details and credentials outside Git.
