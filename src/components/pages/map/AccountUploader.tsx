import { useRef, useState } from "react";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { parseRowsToAccounts, type UploadedAccount } from "@/lib/accounts";
import type { AccountListState } from "./useAccountList";
import { listSummary, storesWord, toListInput } from "./accountStores";
import { cleanAccountListBeforeUpload } from "./accountMapIntelApi";

/**
 * The brand's account list: upload a CSV or Excel file of stores. The list
 * is saved on the server for the brand, so it is there on any device and for
 * everyone who can see the brand. Rows already on the list are skipped;
 * nothing is removed.
 */

/** Read a file into rows. Rejects with a sentence a person can act on. */
async function readFile(file: File): Promise<UploadedAccount[]> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error(
      "That file is larger than 10 MB. Split it into smaller batches and upload again.",
    );
  }
  if (file.name.toLowerCase().endsWith(".csv")) {
    const { default: Papa } = await import("papaparse");
    return new Promise((resolve, reject) => {
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (res) =>
          resolve(parseRowsToAccounts(res.data, res.meta.fields ?? [])),
        error: (e) => reject(new Error(e.message)),
      });
    });
  }
  const [buf, XLSX] = await Promise.all([
    file.arrayBuffer(),
    import("xlsx"),
  ]);
  const wb = XLSX.read(buf, { sheetRows: 5000 });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet, {
    defval: "",
  });
  return parseRowsToAccounts(rows, Object.keys(rows[0] ?? {}));
}

// A ready-to-fill CSV whose headers match what parseRowsToAccounts detects.
// Header row only: no made-up stores in a file people will send back to us.
function downloadTemplate() {
  const csv = ["Name", "Address", "City", "State", "Zip", "Chain"]
    .map((c) => `"${c}"`)
    .join(",");
  // UTF-8 BOM so Excel opens it with the right encoding.
  const blob = new Blob(["\ufeff" + csv + "\r\n"], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "spark-account-list-template.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function statusLine(list: AccountListState): string {
  if (list.status === "off") return "Choose a brand to see or upload its account list.";
  if (list.status === "loading") return "Loading the saved list.";
  if (list.status === "error") return "The saved account list could not be loaded.";
  const s = listSummary(list.entries);
  if (s.total === 0) return "No account list has been uploaded for this brand.";
  const parts = [`${storesWord(s.total)} on the list`, `${s.placed.toLocaleString("en-US")} on the map`];
  if (list.placing) {
    const done = list.placing.total - list.placing.remaining;
    parts.push(
      `looking up addresses: ${done.toLocaleString("en-US")} of ${list.placing.total.toLocaleString("en-US")}`,
    );
  } else if (s.pending > 0) {
    parts.push(
      list.lookupOff
        ? `${s.pending.toLocaleString("en-US")} waiting: address lookup is not available right now`
        : `${s.pending.toLocaleString("en-US")} waiting for an address lookup`,
    );
  }
  if (s.unplaceable > 0) {
    parts.push(`${s.unplaceable.toLocaleString("en-US")} without a findable address`);
  }
  return `${parts.join(" · ")}.`;
}

export function AccountUploader({
  list,
  quiet = false,
}: {
  list: AccountListState;
  /** Text action, for the empty store list. The full card is the hero. */
  quiet?: boolean;
}) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const { tenantId } = useAuthStore();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const canUpload = list.status === "ready" && !busy;

  const onFile = async (file: File) => {
    if (list.status !== "ready") return;
    setBusy(true);
    try {
      const rows = await readFile(file);
      if (rows.length === 0) {
        showAlert("That file has no rows with a store name.", "warning");
        return;
      }
      let inputs = rows.map(toListInput);
      let cleanupNote = "";
      if (tenantId) {
        try {
          const cleaned = await cleanAccountListBeforeUpload(tenantId, inputs);
          if (cleaned.rows.length > 0) {
            inputs = cleaned.rows.map((r) => ({
              name: r.name,
              address: r.address,
              city: r.city,
              state: r.state,
              zip: r.zip,
              chain: r.chain,
              notes: r.notes,
              lat: r.lat ?? null,
              lng: r.lng ?? null,
            }));
            const fixes: string[] = [];
            if (cleaned.cleanedNames > 0) {
              fixes.push(`${cleaned.cleanedNames} store names normalized`);
            }
            if (cleaned.splitAddresses > 0) {
              fixes.push(`${cleaned.splitAddresses} addresses parsed`);
            }
            if (cleaned.dedupedInFile > 0) {
              fixes.push(`${cleaned.dedupedInFile} file duplicates merged`);
            }
            if (fixes.length > 0) {
              cleanupNote = ` (${fixes.join(", ")})`;
            }
          }
        } catch {
          /* Fall back seamlessly to local parsed rows if AI cleanup is unreachable */
        }
      }
      const res = await list.upload(inputs);
      const skipped = res.duplicates + res.skipped;
      showAlert(
        skipped > 0
          ? `Added ${storesWord(res.added)}${cleanupNote}. ${skipped.toLocaleString("en-US")} were already on the list or had no name.`
          : `Added ${storesWord(res.added)}${cleanupNote}.`,
        "success",
      );
    } catch (e) {
      showAlert(`The file was not saved: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept=".csv,.xlsx,.xls"
      style={{ display: "none" }}
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void onFile(f);
        e.target.value = "";
      }}
    />
  );

  if (quiet) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {fileInput}
        {list.status !== "ready" ? (
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }} role="status">
            {statusLine(list)}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!canUpload}
          className="text-xs underline disabled:no-underline disabled:opacity-50"
          style={{
            color: "var(--spark-text-secondary)",
            background: "none",
            border: 0,
            padding: 0,
            cursor: canUpload ? "pointer" : "default",
          }}
        >
          {busy ? "Cleaning & saving…" : "Upload account list"}
        </button>
        <button
          type="button"
          onClick={downloadTemplate}
          className="text-xs underline"
          style={{
            color: "var(--spark-text-meta)",
            background: "none",
            border: 0,
            padding: 0,
            cursor: "pointer",
          }}
        >
          Template
        </button>
      </div>
    );
  }

  return (
    <div
      className="spark-card px-4 py-3 flex items-center justify-between flex-wrap gap-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0];
        if (f && canUpload) void onFile(f);
      }}
    >
      {fileInput}
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">Account list</h3>
        <p
          className="text-xs mt-1"
          style={{ color: "var(--spark-text-secondary)" }}
          role="status"
        >
          {statusLine(list)}
        </p>
        <p className="text-xs mt-1" style={{ color: "var(--spark-text-meta)" }}>
          Upload a CSV or Excel file with name, address, city, state, zip and chain.
          Messy distributor names and addresses are automatically normalized before geocoding.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={downloadTemplate}
          className="spark-btn-ghost"
        >
          Template
        </button>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!canUpload}
          className="spark-btn-primary"
        >
          {busy ? "Cleaning & saving…" : "Upload file"}
        </button>
      </div>
    </div>
  );
}

export default AccountUploader;
