# Engineering Dashboard V1

Engineering Dashboard is available at `/{locale}/engineering-dashboard` from Home → Engineering. The dashboard uses published snapshots to compare the authorized Engineering Teams, show individual workload and drill into completed rows. Excel remains the source for project changes.

Engineering charts use the same card, hover and keyboard interactions, and PNG/SVG download controls as Sales. The chart workbook offers an independent Chinese or English choice and places each chart's numeric table and image on one sheet. Chart context includes the business date and the contributing Teams' report dates. Engineering LIST CSV is scoped to the current view and drilldown.

The management summary provides a collapsible Team comparison. Its Team links open the corresponding overview. The workspace navigation keeps view and filter controls together with a LIST shortcut. The project table keeps identity visible during desktop scrolling and uses project cards on narrow screens.

## Source inventory

The demo workbook names and project detail tabs below identify seven Engineering Teams. Counts refer to the supplied files. A populated row means the original A cell holds a project number. T continuation rows have an empty A cell and a verified project link. Completion counts include linked continuation rows when their own source M says 已完成.

| Team | Workbook | Project detail tab | Declared source date / saved calculation date | A rows / distinct A identifiers / T continuations | Completed / reliable R date |
| --- | --- | --- | --- | --- | --- |
| D3 | D3项目组周报管理看板新模板20261130（更新）.xlsx | D3工程组 项目明细 11月 | 2026-11-30 / 2026-12-01, Review | 95 / 89 / 0 | 20 / 2 |
| EL-TR-Wade | EL-TR-Wade 项目组周报管理看板新模板20261120.xlsx | EL TR 组项目明细（11月） | 2026-11-20 / 2026-11-20 | 47 / 31 / 0 | 2 / 0 |
| FENTY | FENTY项目组周报管理看板新模板20261130.xlsx | Fenty 工程组项目明细 | 2026-11-30 / 2026-12-01, Review | 55 / 36 / 0 | 19 / 12 |
| FR | FR项目组周报管理看板新模板20261130.xlsx | FR工程组项目明细11月 | 2026-11-30 / 2026-11-30 | 53 / 34 / 13 | 13 / 9 |
| LVMH | LVMH项目组周报管理看板新模板20261130.xlsx | LV组项目明细 11月 | 2026-11-30 / 2026-11-30 | 61 / 47 / 0 | 18 / 4 |
| Sephora | Sephora项目周报管理看板新模板20261130.xlsx | Sephora 工程组项目明细（11月） | 2026-11-30 / 2026-11-30 | 49 / 25 / 0 | 8 / 5 |
| SH Loreal | SH Loreal_最终版_防呆+结构保护+可隐藏行列+图表可编辑_20261124.xlsx | SH欧莱雅工程组项目明细（11月） | 2026-11-24 / 2026-11-24 | 11 / 9 / 9 | 1 / 0 |

The group sheet is 组项目状态 except FR, which uses 组看板分析. The personal sheets are 个人进度清单 in D3, 工程师个人项目清单 in FR and Sephora, 工程师个人进度 in SH Loreal, and 工程师个人进度清单 in the other three. All seven include 已完成 and the hidden 辅助表, 辅助表（工程师-邮箱）, and 看板数据源. EL-TR-Wade and Sephora also have a blank hidden Sheet1. In these legacy workbooks the supporting sheets reconcile source results and supply no additional project or completion rows.

The reviewer enters the actual source data cutoff (`reportDate`). A1 and the dated G/N headers use `TODAY()` in the demo. They show the cached calculation date. The filename and calculation dates remain review evidence even if a later template save changed them. D3 and FENTY use the confirmed November 30 reporting period and retain the December 1 calculation date in the review.

The header groups authorized Teams by cutoff and identifies unpublished Teams separately. The countdown date follows Singapore time. The Team comparison, project sources, scoped chart exports and CSV carry the published cutoff. Completion dates later than the cutoff are flagged for review in the summary and source rows. Both the recorded M status and literal R date remain intact.

## Automatic archiving in the Engineering template

The seven December templates carry a December 21, 2026 source cutoff. December 25 in the supplied filenames was a template edit date. Enter the actual cutoff for each later submission. The report date remains independent of the day a user edits or archives a row.

- In desktop Excel with VBA available, use the M dropdown on a numbered detail row. Selecting 已完成 moves the row and its in-cell photos to 已完成, compacts the remaining detail rows, updates the status fields, and stamps an empty R with the local date. A supplied R is preserved. Historical blank dates remain undated. Keep a copy before bulk changes, as macro actions do not support the normal Excel Undo workflow.
- To reopen a project, double-click its archived M or choose a different M status. The row returns at the end of the detail list. The template restores the saved milestone and clears an unchanged automatic stamp. A pre-existing completion date is retained. Double-click the title of the affected sheet to reconcile saved status changes made while macros were unavailable. Reconciliation does not invent dates.
- The numbered input area on each sheet is rows 4–1040. Enter an A value on every project row. The template uses a separate W key per row, so repeated project numbers can retain different owners and photographs. Enter new work on the detail tab. Use in-cell images. The template flags floating pictures that could become detached during compaction. Cross-row photos with ambiguous ownership are held apart for manual review.
- The group and individual sheets use a hidden combined calculation source. Only active items feed the risk list. The web importer reads the two primary tabs directly. It does not use the combined formulas or execute workbook code. The reviewable source for the workbook events is [ThisWorkbook.vba](../scripts/engineering/ThisWorkbook.vba). Keep the distributed workbook as `.xlsm` to retain automatic movements.
- A macro-enabled upload, or an `.xlsx` with an archive marker, requires the visible detail sheet and 已完成 with matching fields, photo positions and literal `DIAM_ARCHIVE_V1` at W3. Column W on each data row is the persistent row key. Duplicate keys, formula keys, invalid templates and non-completed archive records block import. Missing keys, unlinked rows and completions awaiting movement in detail are review findings. Unmarked legacy `.xlsx` files continue to use only their detail sheet. Review and publish remain separate steps. Sheet name and row number identify the source in the dashboard and CSV.

## Import and calculation contract

- The revised detail tab `项目进度明细（新版）` uses the same required header and unique visible sheet checks. Its filename identifies the Team. Photo columns follow their headers.
- Native Excel in-cell pictures use the cell value metadata, local rich value structure and image relationship. Only unambiguous internal image references in recognized photo columns on attributable project rows are used. Ambiguous links remain in review.

- The parser recognizes one visible project detail tab from its name and actual header row. It reads market, project type, weekly update, engineer, TD, VM, BOM, engineering stage, milestone, completion date and notes from labeled source cells. SH Loreal uses D for project type description and E/F for photos. The other six use D/E/F for photos. The email column and engineer directory are omitted from website data.
- Keep every original detail row and its row number within the originating Team and snapshot. Repeated A identifiers retain their separate engineer, stage and photo assignments. A blank A may link to an earlier row through the original T value. A substantive row with no reliable link remains available for review and outside totals. Sephora row 53 is one such source gap. Workbook template filler formulas and derived summary tables do not create dashboard rows.
- The visible team stage, status, countdown and workload charts use populated A rows. The individual Excel chart and list also use populated A rows and match on the selected H value. Linked rows remain attributable to the same project and appear in the appropriate source detail. The derived FR risk list also pulled in one linked overdue row while its chart counted two A overdue rows. Website chart filters use the same counted row set as the matching drilldown. The complete view uses all attributable rows whose own M is 已完成.
- The website reads N/P/Q as saved evidence. O supplies the live date. BOM remains a separate source date. The business date uses Asia/Singapore. Valid O dates yield overdue below zero, due today at zero, due soon at 1–2 days, attention at 3–7 days and normal at 8 days or more. The status chart combines 0–7 days under Due Soon / Due. The countdown chart uses overdue, 0–7, 8–15, 16–30 and 31+ day ranges. A missing date is pending. Completed, cancelled and paused source stages have their own status and take priority over date ranges.
- Only attributable completed rows with a reliable literal R date enter a completion-date range. Excel formula results, blanks and errors stay undated. The supplied 已完成 tab uses an array formula over detail R and cannot supply an independent date.

At the saved workbook calculation date, the independently recomputed O-based 0–7 / 8–15 / 16–30 / 31+ / overdue / pending / completed counts before stage-priority normalization are **4 / 0 / 3 / 2 / 2 / 32 / 10** for FR and **2 / 0 / 3 / 0 / 5 / 1 / 0** for SH Loreal. Each matches its source chart. FR's website status moves one pending row to Paused and two to Cancelled from original M evidence. FR has 13 completed detail rows including three continuations, and SH Loreal has one completed continuation. D3 and LVMH each have a saved countdown bucket discrepancy from O at a range boundary. Some Excel stage charts display a subset of their own recorded stages.

## Workbook charts on the website

The seven workbooks each provide five group charts and one personal chart. The website builds them from the published detail rows in the selected, authorized scope.

| Workbook analysis | Source measure | Website visualization |
| --- | --- | --- |
| 工程项目各节点统计 | Project row counts by engineering stage in M | Horizontal bars for the recorded stages |
| 项目状态汇总 | Project row counts by the Q summary category | Vertical columns for counts by the live normalized status |
| Project status proportions | The same Q counts used by 项目状态汇总 | Donut showing the share of the same scoped project rows |
| 工程进度倒计时区 | Project row counts within the N countdown ranges | Vertical columns using the same ranges, recalculated from O and the business date |
| 按工程师统计 | Project row counts by H, split into total, completed and remaining | Clustered vertical columns with three series. Remaining is total minus completed. |
| 工程状态分布（按所选工程师） | M stage counts for the selected engineer in H | Horizontal bars in the By Engineer view, including the selectable unassigned scope |

## Review and access

- Open Import from Engineering Dashboard, then select the Team and report date. Analysis verifies the template and reports the affected Team, dates and validation status. Review the result and publish explicitly. Each publish replaces that Team's active snapshot and keeps other Teams' snapshots. Use the existing audited revision workflow for restoration.
- A module grant opens the page. Team grants determine which projects, photos and exports a user can access. Engineering Team grants are separate from Sales Entity grants. A Super Admin can manage the scope. Merry's Team membership awaits owner confirmation.
- The photo parser uses relationship IDs and the confirmed template's photo columns to attribute cell images and floating pictures. Ambiguous drawings, unresolved links and orphan pictures are reported for review. Original files and WebP thumbnails and previews use the private `DIAM_IMPORT_ARCHIVE` volume. Published row and Team scope control asset delivery.
- The Engineering upload screen sends a workbook as the body of `POST /api/import/analyze?kind=engineering`. Use `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` for .xlsx and `application/vnd.ms-excel.sheet.macroEnabled.12` for .xlsm. The request headers provide the URL-encoded filename (`X-Engineering-File-Name`), Team (`X-Engineering-Team`) and report date (`X-Engineering-Report-Date`). Both formats require the same Team grant, create a review batch and retain the uploaded file extension in private storage. The server reads saved workbook data without executing VBA.
- The request limit is 40 MiB per workbook with a 64 MiB ZIP expansion limit. Multipart clients can use up to 8 KiB of request overhead. For an oversized local file up to 64 MiB, browsers supporting raw DEFLATE streams try lossless repacking. The browser checks member sizes and CRCs and byte-compares every recompressed part, including any macro project. If the result fits, the review identifies the repacked copy using the browser-reported original size (`X-Engineering-Original-Bytes`). Its archive and fingerprint refer to the transmitted copy. The original stays unchanged on the user's computer. Files that cannot be safely reduced remain blocked. See [deployment configuration](deployment.md#engineering-workbook-uploads) for proxy limits.
- The samples contain 198 attributable photo references and 23 unresolved references. D3 has 92 attributable, FENTY 33, FR 35, LVMH 18 and Sephora 20. LVMH has 22 unresolved cross-row pictures, and Sephora has one unresolved picture on row 53. EL-TR-Wade and SH Loreal have no attributable project photos in the supplied files.

Original workbooks, photos and real engineer email addresses stay out of Git. Daily email reminders require separately confirmed recipients, timing, frequency and status scope.

For private sample reconciliation, point `DIAM_ENGINEERING_SAMPLE_DIR` at the supplied demo source directory and run `npx tsx --test tests/engineering-workbook.test.ts`. The checked-in tests also generate a synthetic sample without requiring the private workbooks.
