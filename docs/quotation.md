# Quotation workspace

Open **Quotation** on the signed-in workspace. A blank costing template is
available immediately, with empty project inputs and process-standard values.
Add a part quantity and enter its costs or process times. Active processes need
their standard rates, including an explicitly permitted zero rate.
The **Import Excel** button sits immediately before the account menu in the top
bar. Importing an existing costing workbook starts a quotation using its saved
inputs, formulas and standards. Use **Save quotation** to keep the imported
workbook, items, images, cost edits, classifications and pricing in your
account. The most recently saved quotation opens on entry. Switch between
projects with **Saved quotations**, or use **New quotation** to begin a
separate draft. The store checks the draft revision before updating a quote
edited in another session.

**Saved quotations** opens a searchable list. Search by project number,
quotation name or workbook name and filter by version. The project field
accepts manual entries. On import or for an older record, matching project
codes and a version after an eight-digit date are suggested from the title
or filename. The initial version defaults to A.

After saving once, choose **Save as new version** to keep current edits in
a separate quotation. Confirm or edit the proposed letter sequence (Z, AA,
AB and so on). Each version has its own ID, revision and workbook copy.
**Save quotation** updates only the open version. A copy reads the workbook
from the same owner's source ID and checks its revision. A version label is
unique within a quotation series. Old drafts can be opened without a data
migration.

Saved quotations are private to the owner account. The AWS database stores
them in `diam_quotation_drafts`, separate from dashboard data. Local
development stores them beside the dashboard data file. Existing users can
save quotations when their account has access to the Quotation module.

The reader recognizes costing sheets with `PART NAME` in A7, `PART QUANTITY`
in A10 and a formula in D69. The editor displays business inputs and formula
results through row 70, including the workbook's part columns and totals
beyond U. Formula references can use cells below row 70 and other tabs in
the same workbook, including hidden rate tables. The quotation cover sheet
and drawings do not supply input values. Enter item details and attach
pictures in the quotation grid.

Cost details open in a grouped form with a part selector, editable inputs,
expandable process sections, pricing settings and a separate process-standard
panel. Switch to the worksheet view for the original cell layout. The price
bridge shows the selected original EUR cost, the exchange rate and unit divisor,
the converted cost in the quotation currency, and the marked-up quotation.
The composition panel labels monetary costs in EUR and work time in minutes.
For example, EUR 16.3388955780907 at 1.2818 becomes SGD 20.943196351996658.
Labour included in that source total is not added again.

The cost form and classification export recognize all 25 category labels
in English and Chinese, plus common material or part terms such as “SUS304”
or “不锈钢”. Unmatched descriptions stay unclassified. An explicit “Other”
or “其他” chooses Other. A manual choice
overrides automatic classification and can also leave a part unclassified.
Use **Use automatic category** to restore that behavior. Plastic products
and fabric can also record domestic or imported origin. 3D-printed parts can
record plastic or metal. Parts may stay unclassified. Choose Other for a
part reviewed as outside the named categories.

Download part categories for a separate analysis workbook. Each row is one
part column for one quotation line, with the source sheet and column, stable
category and detail codes, localized labels, and the source part quantity and
EUR subtotal from rows 10 and 60. The part subtotal uses the costing sheet
quantity basis. The quote quantity, exchange rate, markup and any item-level
charges apply in the quotation itself.

Column B standards initially use the workbook values and formulas. Recognized
external process rates start from the numeric value saved in the rate cell,
including when the pricing switch moved to a different column. An active
external rate with no saved numeric value requires manual entry. Imported
cost sheet edits apply to every quotation line and formula referencing that
sheet. The blank template keeps line-specific inputs. Linked standards
recalculate until explicitly overridden. Restore workbook standards to remove
the overrides for that sheet. Same-workbook material tables support exact
`VLOOKUP` formulas. An active reference to an unavailable lookup table or
broken cell surfaces a calculation error. External workbooks are not fetched.

Choose the source cost cell or range for each line. **Pick from worksheet**
links a number or formula result to the active source. **Link part subtotal**
selects row 60 for the current part. A typed cell address can also reference
rows beyond the editor. A range sums up to 300 cells, skipping empty cells.
Text, calculation errors and an entirely empty range leave the cost pending.
Use another source for a non-adjacent cell on the same sheet.

D69 is the default and the
cost basis defaults to one unit. If the chosen amount covers more than one
chargeable unit, enter the corresponding unit count. The quotation quantity
only affects the line amount. For a product made up of multiple cost
details, use **Edit cost** and **Add cost sheet** on its quotation line.
Each source contributes `EUR value ÷ units covered × usage × cost factor × exchange rate`.
Usage and cost factor accept positive decimals and default to 1.
The converted unit costs are added before applying the line's multiplier
and any per-unit charge. A missing cost source leaves the combined quote
pending. For links within part columns on rows 10–60 the analysis export
lists only the selected columns, once per sheet and quotation line. A sheet
summary includes all its parts. Analysis quantities and subtotals retain
their original cost sheet basis.

Enter a default cost markup for the quote.
Each line can override it with a quote multiplier, such as 1.05 for
`unit cost × 1.05`. Leave the line multiplier blank to use
`unit cost × (1 + default markup / 100)`. The workbook template uses EUR for its
cost totals. If the quotation uses a different currency, enter its conversion
rate per EUR. Line amounts use the two-decimal quoted price, and the quotation
total includes the line amounts and any included fixed fees.

Use **Add fixed fee** for freight, tooling or other amounts entered directly
in the quotation currency. Fees bypass exchange and markup. Choose **Unit
price × quantity** or **Split total**. The latter displays a per-unit split
and counts the original total once, even if the split has a rounding remainder.
Fees start included. Uncheck an alternative to display it below the Excel
total. The export also carries project number and version on row 2.

An optional additional quoted amount per unit uses the quotation currency and
is added after the cost markup, before rounding the unit price to two decimals.
Quantity units and item remarks carry through to the Excel export. Additional
amounts retain their input precision in the calculation.

The Excel export includes item details, pictures, quantity, cost per unit,
quoted unit price, line amount and total. The cost is a snapshot of the browser
calculation. The workbook formulas let the exported price, line amount and
total follow edits to cost, default markup, line multipliers and quantity.
