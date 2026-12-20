const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * RFC-4180 CSV cell formatter with spreadsheet formula-injection neutralization.
 * Leading `=`, `+`, `-`, `@`, `\t`, or `\r` on string values are prefixed with `'`
 * so Excel and Google Sheets never evaluate user-facing strings as formulas.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && FORMULA_PREFIX_RE.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Serialize a 2D array of values into RFC-4180 CSV text.
 */
export function toCsvLines(
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
  lineEnding: "\r\n" | "\n" = "\r\n",
): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join(lineEnding);
}

/**
 * Sanitize a human-readable report title into a safe lowercase CSV filename.
 */
export function sanitizeCsvFilename(
  rawTitle: string | undefined,
  suffix = "store-data",
): string {
  const cleaned = (rawTitle || "spark-report")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return `${cleaned || "spark-report"}-${suffix}.csv`;
}

export interface DownloadCsvOptions {
  /** Prepend a UTF-8 BOM so Excel opens non-ASCII text cleanly. Defaults to true. */
  bom?: boolean;
  /** Ensure the downloaded text ends with a newline. Defaults to false. */
  trailingNewline?: boolean;
}

/**
 * Trigger a browser download of a UTF-8 CSV file.
 */
export function downloadCsvFile(
  filename: string,
  csvContent: string,
  options?: DownloadCsvOptions,
): void {
  const bom = options?.bom !== false;
  const body =
    options?.trailingNewline && !csvContent.endsWith("\n")
      ? `${csvContent}\n`
      : csvContent;
  const blob = new Blob([bom ? `\uFEFF${body}` : body], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
