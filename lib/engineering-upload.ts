export const engineeringWorkbookMaxBytes = 40 * 1024 * 1024;

export const engineeringExcelContentType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const engineeringMacroContentType =
  "application/vnd.ms-excel.sheet.macroenabled.12";

export function engineeringWorkbookContentType(fileName: string) {
  if (fileName.startsWith("~$") || /[\\/\u0000-\u001f\u007f]/.test(fileName))
    return null;
  if (/^.+\.xlsx$/i.test(fileName)) return engineeringExcelContentType;
  if (/^.+\.xlsm$/i.test(fileName)) return engineeringMacroContentType;
  return null;
}

export const engineeringUploadHeaders = {
  fileName: "X-Engineering-File-Name",
  team: "X-Engineering-Team",
  reportDate: "X-Engineering-Report-Date",
  originalBytes: "X-Engineering-Original-Bytes",
} as const;
