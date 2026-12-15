# Account module and export permissions

Suppliers Portal appears directly on Home for active APAC Super Admin accounts. The Dashboard session protects every supplier page, API, and attachment. See [Suppliers Portal](suppliers-portal.md).

An account can optionally specify an `access` object with a `modules` allowlist and an `export` boolean. Sales contains `overview` (all Sales Performance views), `pipeline`, `sales-operations`, and `ar-aging`. Extra Tools contains `quotation`. Engineering requires `engineering-dashboard`. Accounts without this object retain access to the original five modules and exports. A Super Admin with the default policy also has Engineering access. The Logistics landing page is available to Super Admin.

These controls are additional to Entity permissions and roles. Module access does not grant Entity access, editing, publishing or account administration. Read-only finance accounts can view the three China Entities in Sales Performance, Sales Operations and AR while having Pipeline, Quotation and export disabled.

The home cards, global navigation and direct page rendering follow the module policy. Dashboard, customer-analysis, Pipeline and AR data APIs enforce access on the server. Disabled export hides XLSX, chart-image and CSV controls and rejects the data-export APIs. Super Admin account updates validate this configuration and preserve it when an edit does not specify a replacement.

Logistics Statistics contains International Exports and Domestic Freight Costs. The domestic report and its API also require DDC view. See [Domestic Freight Costs](domestic-freight.md).

## Super Admin configuration

Open `/{locale}/admin`, select an account or choose **Add account**, then set **Module permissions** and **Allow data exports** before saving. The department selector reflects the modules available to the account. Import and publish rights continue to follow role and Entity Edit permissions.

Existing accounts display their configured policy. Editing only ordinary account fields preserves an existing policy. Disabled accounts display their saved configuration so it can be reviewed before restoration. A non-administrator with every module turned off can sign in to Home.

Save changes explicitly. Drafts survive switching accounts within the page and Reset edits restores the saved values. Successful account updates invalidate existing sessions and record the actor, target and time in the account audit. When updating their own account, the administrator receives a success screen with a link to sign in again. English and Chinese labels are supplied. Permission and interaction tests use isolated synthetic accounts; rollout does not rewrite existing account policies.

Exports are an account-wide switch within the granted modules and Entity scope. It includes local Quotation Excel downloads as well as Sales/AR Excel, CSV and chart downloads. It is not a separate permission per file format.

## Sales team viewers

Super Admins can enter one reporting team per line for a viewer. The allowlist further narrows Entity and module access, including direct requests with an empty or different team filter. Both Panny subteams can be granted together. Blank and unassigned source team names are excluded. The team policy blocks editing and export independently of the export checkbox. The team-scoped Entity grants are stored separately, so an earlier release that does not understand team scopes has no Entity data access for these accounts. Engineering access continues to use its separate Engineering Team grants.

Sales Performance uses only attributed weekly Prospect and team actuals/budgets. Entity-level targets and unallocated customer finance views are unavailable in team scope. Pipeline scopes both current and comparison CRM rows. AR and its history omit shared receipts and any unassigned invoices. Sales Operations scopes workflow records, AR balances and invoice follow-up before presenting totals. Its legacy order-register/detail endpoints and linked DEHK original prices require unrestricted Entity access. Stored source data stays unchanged.
