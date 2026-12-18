import { Suspense, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download } from "lucide-react";
import { useNavigate } from "react-router";
import { fetchQuery } from "relay-runtime";
import environment, {
  executeAuthenticatedGraphQL,
} from "@api/relay/environment";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkGhostButton from "@/shared/SparkGhostButton";
import Layout from "@/layout/Layout";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { GetUploadUrlQuery } from "@/api/queries/GetUploadUrlQuery";
import type { GetUploadUrlQuery as GetUploadUrlQueryType } from "@api/queries/__generated__/GetUploadUrlQuery.graphql";
import {
  CANONICAL_BULK_COLUMNS,
  REQUIRED_MAPPER_KEYS,
  autoMapBulkHeaders,
  buildNormalizedBulkRows,
  headersMatchCanonicalTemplate,
} from "./bulkColumnMapper";

/**
 * Spark v2 — Bulk request upload.
 *
 * Drop-in replacement for the placeholder Master Tracker "Bulk upload"
 * button that used to navigate to /requests/create. This page wires the
 * backend's request_batch_template_download_url + import_requests_batch
 * mutations into a 3-step UX:
 *
 *   1. Download the per-tenant XLSX template (pre-populated columns +
 *      validation rules).
 *   2. Drop or pick the filled file. We run a dry-run validation first
 *      and surface row-level errors before any DB writes happen.
 *   3. Once dry-run is clean (or kyle explicitly accepts partial
 *      success), commit the import. Success rows show with their new
 *      Request IDs so the team can audit.
 *
 * Works for both admins (logged in as Ignite/Spark admin) and clients
 * (RMM viewing their own tenant). Backend permission checks gate which
 * rows get accepted.
 */

type RowResult = {
  rowNumber: number;
  success: boolean;
  message: string | null;
  requestId: string | null;
  requestUuid: string | null;
  skipped: boolean | null;
};

type ImportResponse = {
  success: boolean;
  message: string;
  totalRows: number | null;
  successCount: number | null;
  failedCount: number | null;
  rolledBack: boolean | null;
  errors: string[] | null;
  rows: RowResult[] | null;
  skippedCount: number | null;
};

async function postGql<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const json = await executeAuthenticatedGraphQL<T>(query, variables);
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join("; "));
  }
  return json.data as T;
}

const Inner: React.FC = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);

  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"idle" | "template" | "dry" | "commit">(
    "idle",
  );
  const [dryResult, setDryResult] = useState<ImportResponse | null>(null);
  const [commitResult, setCommitResult] = useState<ImportResponse | null>(null);
  const [uploadedBlobName, setUploadedBlobName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dropping, setDropping] = useState(false);

  // Client-side custom column mapper state for arbitrary broker/distributor files.
  const [mapperState, setMapperState] = useState<{
    fileName: string;
    sheetNames: string[];
    activeSheet: string;
    sheetsData: Record<
      string,
      { headers: string[]; rows: Record<string, unknown>[] }
    >;
    mapping: Record<string, string>;
    defaultSchedulingStatus: "needs_scheduling" | "already_scheduled";
  } | null>(null);

  const resetFlow = () => {
    setFile(null);
    setDryResult(null);
    setCommitResult(null);
    setUploadedBlobName(null);
    setMapperState(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const downloadTemplate = async () => {
    if (busy !== "idle") return;
    setBusy("template");
    try {
      const data = await postGql<{
        requestBatchTemplateDownloadUrl: {
          success: boolean;
          message: string;
          fileUrl: string | null;
          fileBase64: string | null;
          fileName: string | null;
        };
      }>(
        `
          mutation BatchTemplate($input: RequestBatchTemplateInput!) {
            requestBatchTemplateDownloadUrl(input: $input) {
              success
              message
              fileUrl
              fileBase64
              fileName
            }
          }
        `,
        { input: tenantId ? { tenantId } : {} },
      );
      const r = data.requestBatchTemplateDownloadUrl;
      if (!r?.success) {
        throw new Error(r?.message || "Couldn't generate template.");
      }

      const filename = r.fileName || "spark-bulk-template.xlsx";

      // Inline path (new, preferred). Avoids GCS entirely so an IAM
      // gap on the service account doesn't break downloads. ~30 kB
      // of base64 over the wire — trivial.
      let downloadHref: string;
      let blobUrlToRevoke: string | null = null;
      if (r.fileBase64) {
        const byteString = atob(r.fileBase64);
        const bytes = new Uint8Array(byteString.length);
        for (let i = 0; i < byteString.length; i++) {
          bytes[i] = byteString.charCodeAt(i);
        }
        const blob = new Blob([bytes], {
          type:
            "application/vnd.openxmlformats-officedocument." +
            "spreadsheetml.sheet",
        });
        downloadHref = URL.createObjectURL(blob);
        blobUrlToRevoke = downloadHref;
      } else if (r.fileUrl) {
        downloadHref = r.fileUrl;
      } else {
        throw new Error("Template response was empty.");
      }

      // Trigger a download in a hidden anchor so we don't navigate.
      const a = document.createElement("a");
      a.href = downloadHref;
      a.download = filename;
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (blobUrlToRevoke) {
        // Free the blob after the browser has had a chance to start
        // the download. 30 s is plenty.
        window.setTimeout(() => URL.revokeObjectURL(blobUrlToRevoke!), 30_000);
      }
      showAlert("Template downloaded. Fill it in then drop it back here.", "success");
    } catch (e) {
      showAlert(`Couldn't download template: ${(e as Error).message}`, "error");
    } finally {
      setBusy("idle");
    }
  };

  const uploadAndValidate = async (selected: File) => {
    if (busy !== "idle" || !tenantId) return;
    setFile(selected);
    setDryResult(null);
    setCommitResult(null);
    setUploadedBlobName(null);
    setBusy("dry");
    try {
      // 1. Get signed upload URL
      const timestamp = Date.now();
      const safeName = selected.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `requests/batch-uploads/tenant-${tenantId}/${timestamp}_${safeName}`;
      const uploadData = await fetchQuery<GetUploadUrlQueryType>(
        environment,
        GetUploadUrlQuery,
        {
          filePath,
          contentType:
            selected.type ||
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      ).toPromise();
      const uploadUrl = uploadData?.getUploadUrl?.uploadUrl;
      const blobName = uploadData?.getUploadUrl?.blobName;
      if (!uploadUrl || !blobName) {
        throw new Error("Couldn't get upload URL.");
      }

      // 2. PUT the file to GCS
      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type":
            selected.type ||
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
        body: selected,
      });
      if (!putRes.ok) {
        throw new Error(`Upload failed: ${putRes.statusText}`);
      }
      setUploadedBlobName(blobName);

      // 3. Dry-run import to surface errors before committing
      const data = await postGql<{ importRequestsBatch: ImportResponse }>(
        `
          mutation DryImport($input: ImportRequestsBatchInput!) {
            importRequestsBatch(input: $input) {
              success
              message
              totalRows
              successCount
              failedCount
              skippedCount
              rolledBack
              errors
              rows {
                rowNumber
                success
                message
                requestId
                requestUuid
                skipped
              }
            }
          }
        `,
        {
          input: {
            tenantId,
            file: blobName,
            sheetName: "0",
            dryRun: true,
            rollbackOnError: true,
          },
        },
      );
      setDryResult(data.importRequestsBatch);
    } catch (e) {
      showAlert(`Validation failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy("idle");
    }
  };

  const commitImport = async () => {
    if (busy !== "idle" || !uploadedBlobName || !tenantId) return;
    setBusy("commit");
    try {
      const data = await postGql<{ importRequestsBatch: ImportResponse }>(
        `
          mutation CommitImport($input: ImportRequestsBatchInput!) {
            importRequestsBatch(input: $input) {
              success
              message
              totalRows
              successCount
              failedCount
              skippedCount
              rolledBack
              errors
              rows {
                rowNumber
                success
                message
                requestId
                requestUuid
                skipped
              }
            }
          }
        `,
        {
          input: {
            tenantId,
            file: uploadedBlobName,
            sheetName: "0",
            dryRun: false,
            rollbackOnError: false,
          },
        },
      );
      setCommitResult(data.importRequestsBatch);
      const r = data.importRequestsBatch;
      if (r.success) {
        showAlert(
          `Imported ${r.successCount ?? 0} request${
            (r.successCount ?? 0) === 1 ? "" : "s"
          }.`,
          "success",
        );
      } else if ((r.successCount ?? 0) > 0) {
        showAlert(
          `Imported ${r.successCount} of ${r.totalRows}, ${r.failedCount} failed.`,
          "warning",
        );
      } else {
        showAlert(r.message || "Import failed.", "error");
      }
    } catch (e) {
      showAlert(`Import failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy("idle");
    }
  };

  // Convert a CSV File into an XLSX File client-side so the backend
  // import_requests_batch mutation (which only accepts XLSX) can parse
  // it. Loaded dynamically only when a CSV is dropped so `/requests/bulk`
  // doesn't download the 444 kB `vendor-parsers` chunk on cold load.
  const csvToXlsx = async (csvFile: File): Promise<File> => {
    const [text, XLSX] = await Promise.all([
      csvFile.text(),
      import("xlsx"),
    ]);
    const wb = XLSX.read(text, { type: "string", sheetRows: 5000 });
    // Rename the first sheet to "Requests" so it matches the backend
    // template convention regardless of what the source CSV calls it.
    if (wb.SheetNames.length > 0 && wb.SheetNames[0] !== "Requests") {
      const sheet = wb.Sheets[wb.SheetNames[0]];
      delete wb.Sheets[wb.SheetNames[0]];
      wb.Sheets["Requests"] = sheet;
      wb.SheetNames[0] = "Requests";
    }
    const xlsxArray = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const xlsxBlob = new Blob([xlsxArray], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const newName = csvFile.name.replace(/\.csv$/i, ".xlsx");
    return new File([xlsxBlob], newName, { type: xlsxBlob.type });
  };

  const onPick = async (f: File | null | undefined) => {
    if (!f) return;
    const isCsv = /\.csv$/i.test(f.name);
    if (!isCsv && !/\.xlsx?$/i.test(f.name)) {
      showAlert("Pick a .xlsx, .xls, or .csv file.", "warning");
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      showAlert("Spreadsheet is too large (10 MB maximum). Split the file and try again.", "warning");
      return;
    }

    try {
      const XLSX = await import("xlsx");
      const wb = isCsv
        ? XLSX.read(await f.text(), { type: "string", sheetRows: 5000 })
        : XLSX.read(await f.arrayBuffer(), { type: "array", sheetRows: 5000 });

      const sheetNames = wb.SheetNames.filter(Boolean);
      if (sheetNames.length === 0) {
        showAlert("That spreadsheet doesn't have any tabs.", "warning");
        return;
      }

      const sheetsData: Record<
        string,
        { headers: string[]; rows: Record<string, unknown>[] }
      > = {};
      for (const name of sheetNames) {
        const ws = wb.Sheets[name];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
          defval: "",
          raw: false,
        });
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: "",
        });
        const firstRow = Array.isArray(matrix[0]) ? matrix[0] : [];
        const headers = firstRow
          .map((c) => String(c ?? "").trim())
          .filter(Boolean);
        sheetsData[name] = { headers, rows };
      }

      const primarySheet =
        sheetNames.find((s) => s.toLowerCase() === "requests") ?? sheetNames[0];
      const primaryHeaders = sheetsData[primarySheet]?.headers ?? [];

      // Native Spark templates skip straight into dry-run validation.
      if (headersMatchCanonicalTemplate(primaryHeaders)) {
        setMapperState(null);
        if (isCsv) {
          const converted = await csvToXlsx(f);
          showAlert(
            `Converted ${f.name} to XLSX in your browser — running validation now…`,
            "info",
          );
          uploadAndValidate(converted);
        } else {
          uploadAndValidate(f);
        }
        return;
      }

      // Custom broker/distributor sheet: open interactive column mapper!
      setFile(f);
      setDryResult(null);
      setCommitResult(null);
      setUploadedBlobName(null);
      setMapperState({
        fileName: f.name,
        sheetNames,
        activeSheet: primarySheet,
        sheetsData,
        mapping: autoMapBulkHeaders(primaryHeaders),
        defaultSchedulingStatus: "needs_scheduling",
      });
      showAlert(
        "Custom columns detected — verify your column mapping below before validating.",
        "info",
      );
    } catch (e) {
      showAlert(`Couldn't read file: ${(e as Error).message}`, "error");
    }
  };

  const applyColumnMappingAndValidate = async () => {
    if (!mapperState) return;
    const sheet = mapperState.sheetsData[mapperState.activeSheet];
    if (!sheet) return;
    const missingRequired = REQUIRED_MAPPER_KEYS.filter(
      (k) => !mapperState.mapping[k],
    );
    if (missingRequired.length > 0) {
      showAlert(
        `Map required columns first: ${missingRequired.join(", ")}`,
        "warning",
      );
      return;
    }
    try {
      const XLSX = await import("xlsx");
      const normalizedRows = buildNormalizedBulkRows(
        sheet.rows,
        mapperState.mapping,
        mapperState.defaultSchedulingStatus,
      );
      if (normalizedRows.length === 0) {
        showAlert("No non-empty rows found to validate.", "warning");
        return;
      }
      const outWb = XLSX.utils.book_new();
      const outWs = XLSX.utils.json_to_sheet(normalizedRows);
      XLSX.utils.book_append_sheet(outWb, outWs, "Requests");
      const xlsxArray = XLSX.write(outWb, { bookType: "xlsx", type: "array" });
      const blob = new Blob([xlsxArray], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const baseName = mapperState.fileName.replace(/\.(csv|xlsx?)$/i, "");
      const mappedFile = new File([blob], `${baseName}-mapped.xlsx`, {
        type: blob.type,
      });
      setMapperState(null);
      void uploadAndValidate(mappedFile);
    } catch (e) {
      showAlert(`Couldn't build mapped sheet: ${(e as Error).message}`, "error");
    }
  };

  const totalRows = dryResult?.totalRows ?? commitResult?.totalRows ?? 0;
  const successCount =
    commitResult?.successCount ?? dryResult?.successCount ?? 0;
  const failedCount = commitResult?.failedCount ?? dryResult?.failedCount ?? 0;
  const skippedCount =
    commitResult?.skippedCount ?? dryResult?.skippedCount ?? 0;
  const allRows = useMemo(
    () => commitResult?.rows ?? dryResult?.rows ?? [],
    [commitResult, dryResult],
  );
  const failedRows = useMemo(
    () => allRows.filter((r) => !r.success),
    [allRows],
  );
  const successRows = useMemo(
    () => allRows.filter((r) => r.success),
    [allRows],
  );

  const committed = commitResult !== null;
  // "Clean" means the backend actually validated rows AND none failed — not
  // merely failedCount===0, which is ALSO true for a pre-flight failure that
  // produced zero rows (e.g. tenant misconfig). Requiring success===true and
  // totalRows>0 stops a 0-row error from masquerading as "ready to import".
  const allClean =
    dryResult !== null &&
    dryResult.success === true &&
    (dryResult.totalRows ?? 0) > 0 &&
    (dryResult.failedCount ?? 0) === 0;
  // The dry-run came back unsuccessful but produced no per-row results — a
  // pre-flight failure (unreadable file, no matching tab, tenant not set up,
  // etc.). The real reason lives in message/errors; surface it rather than
  // pretend the file passed.
  const preflightError =
    !committed &&
    dryResult !== null &&
    !allClean &&
    failedRows.length === 0;
  const backendMessage = (commitResult ?? dryResult)?.message ?? null;

  // Lets users debug rejected rows offline. We export the row numbers
  // + error messages so kyle can paste them next to his original sheet
  // and fix in bulk.
  const esc = (raw: string) => {
    const s = (raw ?? "").toString();
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const triggerCsvDownload = (filename: string, body: string) => {
    const blob = new Blob([body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportFailedRows = () => {
    if (failedRows.length === 0) return;
    const lines = ["row,error_message"];
    for (const r of failedRows) {
      lines.push(`${r.rowNumber},${esc(r.message ?? "Unspecified error")}`);
    }
    triggerCsvDownload(
      `spark-bulk-failed-rows-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join("\n"),
    );
  };

  // After a commit, kyle's clients want to paste the new REQ-IDs +
  // UUIDs back into their tracking sheets. Exports row number from
  // their original file plus the REQ-id and UUID we assigned.
  const exportImportedRows = () => {
    if (successRows.length === 0) return;
    const lines = ["row,req_id,request_uuid"];
    for (const r of successRows) {
      const reqId = r.requestId
        ? `REQ-${r.requestId.slice(-4).toUpperCase()}`
        : "";
      lines.push(
        `${r.rowNumber},${esc(reqId)},${esc(r.requestUuid ?? "")}`,
      );
    }
    triggerCsvDownload(
      `spark-bulk-imported-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join("\n"),
    );
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <SparkPageHeader
        eyebrow="Requests"
        title="Bulk upload"
        support="Schedule dozens of activations from a CSV or Excel sheet. Every row is validated before anything writes."
        action={
          <SparkGhostButton onClick={() => navigate("/requests/list")}>
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>Back to tracker</span>
            </span>
          </SparkGhostButton>
        }
      />

      {/* Step 1: template */}
      <div className="spark-card p-5">
        <div className="flex items-start gap-3.5 flex-wrap">
          <div
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-xs font-semibold tab-num mt-0.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border-strong, var(--spark-border))",
              color: "var(--spark-text)",
            }}
          >
            1
          </div>
          <div className="flex-1 min-w-0">
            <p
              className="text-xs font-medium mb-1"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Get the template
            </p>
            <p className="font-bold">Download the per-tenant XLSX</p>
            <p
              className="text-sm mt-1"
              style={{ color: "var(--spark-text-secondary)", lineHeight: 1.5 }}
            >
              Pre-populated columns with dropdowns for activation type
              and tenant. Fill one row per activation, drop the file
              back here when done.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            disabled={busy !== "idle"}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              opacity: busy !== "idle" ? 0.5 : 1,
            }}
          >
            <Download size={14} strokeWidth={2} aria-hidden="true" />
            <span>{busy === "template" ? "Generating…" : "Download template"}</span>
          </button>
        </div>
      </div>

      {/* Quick column reference — so kyle's clients know what they're
          looking at before they crack open the XLSX. Required columns
          flagged with a lime *. */}
      <details className="spark-card p-5">
        <summary
          className="cursor-pointer flex items-center gap-3"
          style={{ listStyle: "none" }}
        >
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Column reference
          </span>
          <span
            className="text-sm font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            What goes in each column
          </span>
          <span
            className="ml-auto text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Expand
          </span>
        </summary>
        <div
          className="mt-4 overflow-x-auto rounded-lg"
          style={{ border: "1px solid var(--spark-border)" }}
        >
          <table className="w-full text-xs" style={{ minWidth: 640 }}>
            <thead
              style={{
                background: "var(--spark-surface-2)",
                borderBottom: "1px solid var(--spark-border)",
              }}
            >
              <tr
                className="text-left text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <th className="px-3 py-2 font-medium">Column</th>
                <th className="px-3 py-2 font-medium">Required</th>
                <th className="px-3 py-2 font-medium">Description</th>
                <th className="px-3 py-2 font-medium">Example</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  // [column, required, description, example]
                  ["date", true, "Activation date (MM/DD/YYYY)", "02/20/2026"],
                  ["start_time", true, "24h start (HH:MM)", "10:00"],
                  ["end_time", true, "24h end (HH:MM)", "14:00"],
                  ["address", true, "Full venue address", "123 Main St"],
                  ["store_number", true, "Retailer store # / identifier", "102"],
                  ["name", false, "Friendly label", "LD Sampling — Whole Foods Lamar"],
                  ["retailer_name", false, "Retailer/chain name", "Whole Foods"],
                  ["city", false, "City", "Austin"],
                  ["state", false, "2-letter state code", "TX"],
                  ["latitude", false, "Decimal latitude (optional)", "30.2672"],
                  ["longitude", false, "Decimal longitude (optional)", "-97.7431"],
                  ["notes", false, "Anything ops needs to know", "Park behind dumpster"],
                  ["requestor_email", false, "Who's submitting", "you@distributor.com"],
                  ["distributor_name", false, "Distributor (free text or template ID)", "RNDC"],
                  ["store_manager_name", false, "Store contact", "John Smith"],
                  ["store_manager_phone", false, "Store contact phone", "+1-555-0101"],
                  ["timezone_code", false, "TZ code (see TimeZones sheet)", "EST"],
                  ["request_type_id", false, "ID from RequestTypes sheet", "1"],
                  ["event_type_id", false, "ID from EventTypes sheet", "1"],
                  ["billing_entity_id", false, "ID from BillingEntities sheet", ""],
                  ["table_size", false, "BA count", "1"],
                  ["product_ids", false, "Comma-sep IDs from Products sheet", "3,7,10"],
                ] as Array<[string, boolean, string, string]>
              ).map(([col, required, desc, example]) => (
                <tr
                  key={col}
                  style={{ borderBottom: "1px solid var(--spark-border)" }}
                >
                  <td
                    className="px-3 py-2 mono"
                    style={{
                      color: required
                        ? "var(--spark-text)"
                        : "var(--spark-text-secondary)",
                    }}
                  >
                    {col}
                    {required && (
                      <span style={{ color: "var(--spark-orange)" }}> *</span>
                    )}
                  </td>
                  <td
                    className="px-3 py-2 text-xs font-medium"
                    style={{
                      color: required
                        ? "var(--spark-text)"
                        : "var(--spark-text-meta)",
                    }}
                  >
                    {required ? "Required" : "Optional"}
                  </td>
                  <td
                    className="px-3 py-2"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {desc}
                  </td>
                  <td
                    className="px-3 py-2 mono text-[11px]"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {example}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p
          className="text-xs mt-3"
          style={{ color: "var(--spark-text-meta)", lineHeight: 1.5 }}
        >
          The downloaded template has companion sheets (TimeZones,
          RequestTypes, EventTypes, BillingEntities, Cities, Products)
          with the correct IDs for your tenant — keep the file open
          alongside your data so you can look up values without
          guessing.
        </p>
      </details>

      {/* Step 2: drop file */}
      <div className="spark-card p-5">
        <div className="flex items-start gap-3.5 flex-wrap mb-4">
          <div
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-xs font-semibold tab-num mt-0.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border-strong, var(--spark-border))",
              color: "var(--spark-text)",
            }}
          >
            2
          </div>
          <div className="flex-1 min-w-0">
            <p
              className="text-xs font-medium mb-1"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Upload and validate
            </p>
            <p className="font-bold">Drop your filled file</p>
            <p
              className="text-sm mt-1"
              style={{ color: "var(--spark-text-secondary)", lineHeight: 1.5 }}
            >
              We run a dry-run first — no rows are written until you
              confirm in step 3.
            </p>
          </div>
        </div>

        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropping(false);
            onPick(e.dataTransfer.files?.[0]);
          }}
          className="rounded-xl p-8 cursor-pointer text-center transition"
          style={{
            background: dropping
              ? "rgba(var(--spark-accent-rgb), 0.06)"
              : "rgba(var(--spark-ink-rgb),0.025)",
            border: `1.5px dashed ${
              dropping
                ? "var(--spark-lime)"
                : "var(--spark-border-strong, var(--spark-border))"
            }`,
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => onPick(e.target.files?.[0])}
          />
          {busy === "dry" ? (
            <p
              className="text-xs font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Uploading and validating…
            </p>
          ) : file ? (
            <>
              <p className="font-bold text-sm">{file.name}</p>
              <p
                className="text-xs font-medium mt-1 tab-num"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {(file.size / 1024).toFixed(1)} KB · Click to replace
              </p>
            </>
          ) : (
            <>
              <p
                className="display text-lg font-bold"
                style={{ letterSpacing: "-0.02em" }}
              >
                Drop XLSX or CSV here
              </p>
              <p
                className="text-xs font-medium mt-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Or click to choose a file (.xlsx, .xls, .csv)
              </p>
            </>
          )}
        </div>
      </div>

      {/* SMART COLUMN MAPPER — single-surface 2-column mapping table */}
      {mapperState ? (() => {
        const activeData = mapperState.sheetsData[mapperState.activeSheet];
        const sourceHeaders = activeData?.headers ?? [];
        const previewRows = buildNormalizedBulkRows(
          (activeData?.rows ?? []).slice(0, 3),
          mapperState.mapping,
          mapperState.defaultSchedulingStatus,
        );
        const missingReq = REQUIRED_MAPPER_KEYS.filter(
          (k) => !mapperState.mapping[k],
        );
        const matchedCount = CANONICAL_BULK_COLUMNS.filter(
          (spec) => Boolean(mapperState.mapping[spec.key]),
        ).length;
        return (
          <div className="spark-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p
                  className="text-xs font-medium mb-1"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Smart column mapper · {matchedCount} of{" "}
                  {CANONICAL_BULK_COLUMNS.length} matched
                </p>
                <p className="font-bold text-base">
                  Map columns from {mapperState.fileName}
                </p>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  We auto-matched your spreadsheet headers to Spark fields. Confirm required columns (*) then validate.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {mapperState.sheetNames.length > 1 ? (
                  <select
                    aria-label="Choose spreadsheet tab"
                    value={mapperState.activeSheet}
                    onChange={(e) => {
                      const nextSheet = e.target.value;
                      const nextHeaders =
                        mapperState.sheetsData[nextSheet]?.headers ?? [];
                      setMapperState((prev) =>
                        prev
                          ? {
                              ...prev,
                              activeSheet: nextSheet,
                              mapping: autoMapBulkHeaders(nextHeaders),
                            }
                          : null,
                      );
                    }}
                    className="spark-input px-2.5 py-1.5 rounded-lg text-xs"
                  >
                    {mapperState.sheetNames.map((sn) => (
                      <option key={sn} value={sn}>
                        Tab: {sn}
                      </option>
                    ))}
                  </select>
                ) : null}
                <select
                  aria-label="Default scheduling status"
                  value={mapperState.defaultSchedulingStatus}
                  onChange={(e) =>
                    setMapperState((prev) =>
                      prev
                        ? {
                            ...prev,
                            defaultSchedulingStatus: e.target.value as
                              | "needs_scheduling"
                              | "already_scheduled",
                          }
                        : null,
                    )
                  }
                  className="spark-input px-2.5 py-1.5 rounded-lg text-xs"
                >
                  <option value="needs_scheduling">
                    Default: Needs scheduling by Ignite
                  </option>
                  <option value="already_scheduled">
                    Default: Already scheduled with account
                  </option>
                </select>
              </div>
            </div>

            <div
              className="overflow-x-auto rounded-lg"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <table className="spark-table w-full text-xs text-left border-collapse">
                <thead
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <tr
                    className="text-xs font-medium"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    <th className="px-3.5 py-2.5 font-medium w-[44%]">
                      Spark Field
                    </th>
                    <th className="px-3.5 py-2.5 font-medium">CSV Column</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--spark-border)]">
                  {CANONICAL_BULK_COLUMNS.map((spec) => {
                    const mappedValue = mapperState.mapping[spec.key] ?? "";
                    const isMatched = Boolean(mappedValue);
                    const isMissingRequired = spec.required && !isMatched;
                    return (
                      <tr key={spec.key}>
                        <td className="px-3.5 py-2 align-middle">
                          <label
                            htmlFor={`bulk-map-${spec.key}`}
                            className="inline-flex items-center gap-1.5 font-medium"
                            style={{ color: "var(--spark-text)" }}
                          >
                            <span>{spec.label}</span>
                            {spec.required ? (
                              <span
                                style={{ color: "var(--spark-orange)" }}
                                title="Required"
                              >
                                *
                              </span>
                            ) : null}
                          </label>
                        </td>
                        <td className="px-3.5 py-2 align-middle">
                          <div className="flex items-center gap-2">
                            <select
                              id={`bulk-map-${spec.key}`}
                              value={mappedValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMapperState((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        mapping: {
                                          ...prev.mapping,
                                          [spec.key]: val,
                                        },
                                      }
                                    : null,
                                );
                              }}
                              className="spark-input flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs"
                              style={
                                isMissingRequired
                                  ? { borderColor: "var(--spark-orange)" }
                                  : undefined
                              }
                            >
                              <option value="">— Skip / Leave blank —</option>
                              {sourceHeaders.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                            <span
                              className="w-5 h-5 flex items-center justify-center shrink-0"
                              title={
                                isMatched
                                  ? "Matched to source column"
                                  : undefined
                              }
                            >
                              {isMatched ? (
                                <Check
                                  size={14}
                                  strokeWidth={2.3}
                                  aria-label="Matched"
                                  style={{
                                    color: "var(--spark-ok-ink, #2b4c08)",
                                  }}
                                />
                              ) : null}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {previewRows.length > 0 ? (
              <div className="space-y-1.5">
                <p
                  className="text-xs font-medium tab-num"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Live preview (first {previewRows.length} of{" "}
                  {(activeData?.rows ?? []).length} rows)
                </p>
                <div
                  className="overflow-x-auto rounded-lg"
                  style={{ border: "1px solid var(--spark-border)" }}
                >
                  <table className="w-full text-xs text-left">
                    <thead
                      style={{
                        background: "var(--spark-surface-2)",
                        borderBottom: "1px solid var(--spark-border)",
                      }}
                    >
                      <tr style={{ color: "var(--spark-text-secondary)" }}>
                        <th className="px-2.5 py-1.5 font-medium">Date</th>
                        <th className="px-2.5 py-1.5 font-medium">Time</th>
                        <th className="px-2.5 py-1.5 font-medium">Store #</th>
                        <th className="px-2.5 py-1.5 font-medium">Address</th>
                        <th className="px-2.5 py-1.5 font-medium">
                          Retailer / Name
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((pr, idx) => (
                        <tr
                          key={idx}
                          style={{
                            borderTop:
                              idx > 0
                                ? "1px solid var(--spark-border)"
                                : undefined,
                          }}
                        >
                          <td className="px-2.5 py-1.5 tab-num">
                            {String(pr.date ?? "") || "—"}
                          </td>
                          <td className="px-2.5 py-1.5 tab-num">
                            {String(pr.start_time ?? "")}–
                            {String(pr.end_time ?? "")}
                          </td>
                          <td className="px-2.5 py-1.5 tab-num">
                            {String(pr.store_number ?? "") || "—"}
                          </td>
                          <td className="px-2.5 py-1.5 truncate max-w-[200px]">
                            {String(pr.address ?? "") || "—"}
                          </td>
                          <td className="px-2.5 py-1.5 truncate max-w-[180px]">
                            {String(pr.retailer_name || pr.name || "—")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
              <span
                className="text-xs"
                style={{
                  color:
                    missingReq.length > 0
                      ? "var(--spark-orange)"
                      : "var(--spark-text-secondary)",
                }}
              >
                {missingReq.length > 0
                  ? `Required columns still unmapped: ${missingReq.join(", ")}`
                  : `All 5 required columns mapped across ${(activeData?.rows ?? []).length} rows.`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetFlow}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    background: "transparent",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={missingReq.length > 0 || busy !== "idle"}
                  onClick={() => void applyColumnMappingAndValidate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
                  style={{
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }}
                >
                  <span>Validate mapped sheet</span>
                  <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* Validation result */}
      {dryResult && (
        <div className="spark-card p-5">
          <div className="flex items-start gap-3.5 flex-wrap mb-4">
            <div
              className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-xs font-semibold tab-num mt-0.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border-strong, var(--spark-border))",
                color: "var(--spark-text)",
              }}
            >
              3
            </div>
            <div className="flex-1 min-w-0">
              <p
                className="text-xs font-medium mb-1"
                style={{
                  color: allClean
                    ? "var(--spark-ok-ink, var(--spark-text-secondary))"
                    : "var(--spark-orange)",
                }}
              >
                {committed
                  ? "Import complete"
                  : allClean
                    ? "Ready to import"
                    : preflightError
                      ? "Couldn't validate"
                      : "Fix these rows"}
              </p>
              <p className="font-bold tab-num">
                {totalRows} row{totalRows === 1 ? "" : "s"} parsed ·{" "}
                <span style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}>
                  {successCount} clean
                </span>{" "}
                ·{" "}
                <span style={{ color: "var(--spark-orange)" }}>
                  {failedCount} error{failedCount === 1 ? "" : "s"}
                </span>
                {skippedCount > 0 && (
                  <>
                    {" "}·{" "}
                    <span style={{ color: "var(--spark-sky, #6ab7ff)" }}>
                      {skippedCount} duplicate
                      {skippedCount === 1 ? "" : "s"} skipped
                    </span>
                  </>
                )}
              </p>
              <p
                className="text-sm mt-1"
                style={{ color: "var(--spark-text-secondary)", lineHeight: 1.5 }}
              >
                {committed
                  ? "Successful rows are now real requests in the queue. Failed rows weren't written."
                  : allClean
                    ? "Every row passed validation. Click 'Import all' to commit."
                    : preflightError
                      ? backendMessage ||
                        "The file couldn't be validated. Check the file and try again."
                      : "Fix the rows below in your spreadsheet, then drop the corrected file back in step 2."}
              </p>
            </div>
            {!committed && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={commitImport}
                  disabled={busy !== "idle" || successCount === 0}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
                  style={{
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                    opacity:
                      busy !== "idle" || successCount === 0 ? 0.5 : 1,
                  }}
                >
                  {busy !== "commit" && allClean ? (
                    <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                  ) : null}
                  <span>
                    {busy === "commit"
                      ? "Importing…"
                      : allClean
                        ? `Import all (${successCount})`
                        : `Import ${successCount} clean rows`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={resetFlow}
                  disabled={busy !== "idle"}
                  className="text-xs font-medium px-3 py-1.5 cursor-pointer"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Start over
                </button>
              </div>
            )}
            {committed && (
              <button
                type="button"
                onClick={() => navigate("/requests/list")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                <span>View tracker</span>
                <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Errored rows */}
          {failedRows.length > 0 && (
            <div
              className="rounded-lg overflow-hidden"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <div
                className="px-4 py-2 flex items-center justify-between"
                style={{
                  background: "rgba(239,90,42,0.06)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="text-xs font-medium tab-num"
                  style={{ color: "var(--spark-orange)" }}
                >
                  Rows to fix · {failedRows.length}
                </span>
                <button
                  type="button"
                  onClick={exportFailedRows}
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                  style={{ color: "var(--spark-orange)" }}
                  title="Download a CSV of the failed rows + error messages so you can fix them in your sheet."
                >
                  <Download size={12} strokeWidth={2} aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
              </div>
              <ul>
                {failedRows.slice(0, 50).map((r) => (
                  <li
                    key={r.rowNumber}
                    className="px-4 py-2 text-sm flex items-start gap-3"
                    style={{
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <span
                      className="text-xs font-medium tab-num shrink-0 px-2 py-0.5 rounded-md mt-0.5"
                      style={{
                        background: "rgba(239,90,42,0.12)",
                        border: "1px solid rgba(239,90,42,0.3)",
                        color: "var(--spark-orange)",
                      }}
                    >
                      Row {r.rowNumber}
                    </span>
                    <span style={{ color: "var(--spark-text-secondary)" }}>
                      {r.message ?? "Unspecified error"}
                    </span>
                  </li>
                ))}
                {failedRows.length > 50 && (
                  <li
                    className="px-4 py-2 text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    …and {failedRows.length - 50} more — fix in spreadsheet, then re-upload.
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Imported rows (after commit) */}
          {committed && successRows.length > 0 && (
            <div
              className="rounded-lg overflow-hidden mt-3"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <div
                className="px-4 py-2 flex items-center justify-between"
                style={{
                  background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb),0.06))",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="text-xs font-medium tab-num"
                  style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
                >
                  Imported · {successRows.length}
                </span>
                <button
                  type="button"
                  onClick={exportImportedRows}
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                  style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
                  title="Download a CSV of the imported rows + new REQ-IDs so you can paste back into your tracking sheet"
                >
                  <Download size={12} strokeWidth={2} aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
              </div>
              <ul>
                {successRows.slice(0, 30).map((r) => (
                  <li
                    key={r.rowNumber}
                    className="px-4 py-2 text-sm flex items-center gap-3"
                    style={{
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <span
                      className="text-xs font-medium tab-num shrink-0 px-2 py-0.5 rounded-md"
                      style={{
                        background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb),0.12))",
                        border: "1px solid var(--spark-ok-border, rgba(var(--spark-accent-rgb),0.3))",
                        color: "var(--spark-ok-ink, var(--spark-text))",
                      }}
                    >
                      Row {r.rowNumber}
                    </span>
                    <span className="tab-num" style={{ color: "var(--spark-text-secondary)" }}>
                      {r.requestId
                        ? `REQ-${r.requestId.slice(-4).toUpperCase()}`
                        : "Imported"}
                    </span>
                    {r.requestUuid && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/request/view/${r.requestUuid}`)
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium ml-auto cursor-pointer"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        <span>View</span>
                        <ArrowRight size={12} strokeWidth={2} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
                {successRows.length > 30 && (
                  <li
                    className="px-4 py-2 text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    …and {successRows.length - 30} more.
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default function SparkBulkUpload() {
  return (
    <Layout>
      <Suspense
        fallback={
          <div
            aria-busy="true"
            aria-label="Loading bulk upload"
            className="space-y-6 max-w-4xl"
          >
            <div className="space-y-2">
              <div className="skeleton-block h-3 w-20 rounded" />
              <div className="skeleton-block h-7 w-44 rounded-md" />
              <div className="skeleton-block h-4 w-96 max-w-full rounded" />
            </div>
            <div className="spark-card p-5 space-y-3">
              <div className="flex items-start gap-3.5">
                <div className="skeleton-block h-6 w-6 rounded-md shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton-block h-3 w-28 rounded" />
                  <div className="skeleton-block h-5 w-60 rounded" />
                  <div className="skeleton-block h-4 w-80 max-w-full rounded" />
                </div>
                <div className="skeleton-block h-10 w-40 rounded-lg shrink-0" />
              </div>
            </div>
            <div className="spark-card p-5 space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="skeleton-block h-6 w-6 rounded-md shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton-block h-3 w-32 rounded" />
                  <div className="skeleton-block h-5 w-48 rounded" />
                </div>
              </div>
              <div className="skeleton-block h-28 w-full rounded-xl" />
            </div>
          </div>
        }
      >
        <Inner />
      </Suspense>
    </Layout>
  );
}
