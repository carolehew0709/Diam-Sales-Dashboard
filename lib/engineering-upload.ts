export const engineeringWorkbookMaxBytes = 33 * 1024 * 1024;

export const engineeringExcelContentType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const engineeringUploadHeaders = {
  fileName: "X-Engineering-File-Name",
  team: "X-Engineering-Team",
  reportDate: "X-Engineering-Report-Date",
} as const;
