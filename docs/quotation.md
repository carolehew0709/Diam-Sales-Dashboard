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
the same workbook, including hidden rate tables.

## Importing cover items

After detecting a supported cost workbook, preview visible cover tables with
Name (or Item), Description and Qty headers. Select sheets or individual
items, or choose **Cost sheets only**. The preview ignores option-price
columns, prototype pages without Qty, and subsequent tooling sections.
Names, sizes, descriptions and positive integer quantities come from the
source. The first embedded PNG/JPEG anchored within each item's picture
column and rows is used when readable. Other pictures can be added by hand.

A vertically merged name defines one item. Preserve its distinct quantity
tiers in source order and keep the originating sheet and row in the draft.
A single quantity is selected automatically. Choose one tier per item, type
a quantity or use the batch tier buttons. A missing tier on a multi-tier
item clears its quantity for review. Single quantities remain unchanged.
Only the selected quantity contributes to the quotation and its Excel export.

A direct unit-price formula pointing to a single recognized sheet can
suggest a row 60 part, D69, or a row 4 reference whose positive cached
value matches D69. Different or compound references need manual cost
selection. Review all links. Imported items begin in EUR with no markup.
Enter pricing explicitly. Cover prices, multipliers and options are excluded.

## Costs and categories

Cost details open in a grouped form with a part selector, editable inputs,
expandable process sections, pricing settings and a separate process-standard
panel. Switch to the worksheet view for the original cell layout. The price
bridge shows the selected original EUR cost, the exchange rate and unit divisor,
the converted cost in the quotation currency, and the marked-up quotation.
The composition panel labels monetary costs in EUR and work time in minutes.
For example, EUR 16.3388955780907 at 1.2818 becomes SGD 20.943196351996658.
Labour included in that source total is not added again.

The cost form and classification export recognize 27 built-in category labels
in English and Chinese, plus common material or part terms such as “SUS304”
or “不锈钢”. Unmatched descriptions stay unclassified. An explicit “Other”
or “其他” chooses Other. A manual choice
overrides automatic classification and can also leave a part unclassified.
Use **Use automatic category** to restore that behavior. Plastic products
and fabric can also record domestic or imported origin. 3D-printed parts can
record plastic or metal. Parts may stay unclassified. Choose Other for a
part reviewed as outside the named categories.

Built-in categories include fire-rated board and aluminum sheet.
Plastic terms include acrylic, PMMA, PC, PET, PS, PETG and ABS.
**Categories & keywords** lets all non-system users with Quotation access
append category names or literal keywords shared by quotation users.
These entries are visible to the team. Names use a stable `custom:` prefix
internally. Manual overrides take priority, followed by the longest matching
shared keyword, then built-in rules. Reload to pick up another user's updates.
Do not enter customer or project details as shared terms.

GET and POST on `/api/quotation/categories` check module access. POST checks
the origin, writable storage and revision before appending. Conflicting
revisions return 409. The shared dictionary is stored in the single row of
`diam_quotation_categories` or the separate local `quotation-categories.json`
file. No drafts or workbook contents are shared.

Download part categories for a separate analysis workbook. Each row is one
part column for one cost source on a quotation line. Column J shows parts per
quoted unit (row 10 × usage ÷ units covered). K and L preserve the original
row 60 subtotal in EUR and row 10 quantity. M–P show the source reference,
units covered, usage and cost factor. Q scales the original subtotal by usage
and units covered. R includes the cost factor. Quote quantity, FX, markup
and extra charges stay out of the report. These are row 60 part subtotals.
A selected input cell or sheet-level adjustments can differ from their sum.
A missing original quantity or subtotal remains blank.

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
Enter `E60:H60` or `E60-H60` for a four-cell sum. A hyphen in this
field denotes a range. Use another source for a non-adjacent cell.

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
lists only selected columns. A sheet summary includes all its parts.
Separate sources on the same sheet retain their own usage and factors.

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
