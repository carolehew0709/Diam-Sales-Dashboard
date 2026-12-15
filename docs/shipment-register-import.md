# International export register intake

The International Exports tab in Logistics Statistics reads the existing shipment register. The intake command analyzes the prepared DDC annual export workbook, identifies the detail sheet by its name and verifies the final source headers. Row 4 is the secondary header. Rows with an invoice, job or transport document reference are eligible, including historical entries with no registration date or no invoice number.

The parser maps the fee fields using the source workbook layout. In particular, the source AR and AV tax cells contribute to domestic leg tax in RMB, AW identifies the USD debit note and AX contains the USD main freight charge. Source BD through BI are destination fee inputs. BK and BL contribute duty and VAT to destination tax in USD. Source BJ is destination HS code evidence. Fees and source control totals are separate. Text where a number or date cannot be parsed, unsupported shipping terms or modes, and source tax split values stay in the original-workbook detail and Excel export. The supported options for new entries remain the same.

Deduplication compares the complete source row before normalization. The first copy of an exact repeated row is imported. Distinct shipments that share an invoice number are retained. Publishing a reviewed workbook appends new rows to DDC and leaves existing records and other Entities intact. Exact source rows are idempotent across publications. A changed row is a new candidate and should be reviewed against its existing entry before publication.

```sh
npx tsx scripts/shipment-register-import.ts review WORKBOOK.xlsx
node --env-file=.env.local --import tsx scripts/shipment-register-import.ts publish WORKBOOK.xlsx REVIEWED_SHA
```

Run review first and reconcile the quantity of source rows, suppressed exact repeats, blank identifiers/dates and per-currency cost controls. The explicit publication command requires the reviewed SHA-256 and a configured DDC administrator on PostgreSQL. Workbook contents and review evidence with individual data stay private.
