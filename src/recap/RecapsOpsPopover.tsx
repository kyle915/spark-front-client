import { useState, type CSSProperties, type RefObject } from "react";
import { useNavigate } from "react-router";
import LinkedSheetChip from "@/components/inputs/LinkedSheetChip";
import { useAlertStore } from "@/store/alertStore";
import { recapConversionPercent } from "@/shared/sparkStat";
import { formatShortEntityCode } from "@/utils/shortEntityCode";
import ExportReceiptsButton from "./ExportReceiptsButton";
import ImportConnecteamButton from "./ImportConnecteamButton";
import type { Recap } from "./SparkRecapsList";

// Index of the "BA Name" column in the CSV / copy-for-Sheets exports.
// Brand users get the export without it.
const BA_NAME_COL = 6;

const ghostBtn: CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

const conversionStr = (r: Recap, empty: string): string =>
  recapConversionPercent({ ...r, requestType: null }, empty);

export default function RecapsOpsPopover({
  panelRef,
  isClient,
  visibleRecaps,
  onClose,
}: {
  panelRef: RefObject<HTMLDivElement | null>;
  isClient: boolean;
  visibleRecaps: Recap[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [recapCopyState, setRecapCopyState] = useState<
    "idle" | "copying" | "copied"
  >("idle");

  // CSV export of the currently-visible recaps (respects retailer /
  // state / RMM / search filters). Filename includes today's date.
  const exportCsv = () => {
    if (visibleRecaps.length === 0) {
      showAlert("Nothing to export — no recaps match the current filters.", "info");
      return;
    }
    const esc = (raw: string | number | null | undefined) => {
      const s = (raw ?? "").toString();
      if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const header = [
      "R-ID",
      "Name",
      "Retailer",
      "State",
      "Date",
      "Request Type",
      "BA Name",
      "BA Type",
      "Status",
      "Engagements",
      "Consumers Sampled",
      "Products Sold",
      "Cans Sold",
      "Packs Sold",
      "Account Spend",
      "Conv %",
      "Files",
      "UUID",
    ];
    const lines = [
      header.filter((_, i) => !isClient || i !== BA_NAME_COL).join(","),
    ];
    for (const r of visibleRecaps) {
      const conv = conversionStr(r, "");
      lines.push(
        [
          formatShortEntityCode("R", r.uuid),
          r.name,
          r.retailerName,
          r.stateCode ?? "",
          r.date,
          r.requestType ?? "",
          r.baName,
          r.isExternalBa ? "external" : r.baName ? "spark" : "",
          r.approved ? "approved" : "draft",
          r.engagements ?? "",
          r.consumersSampled ?? "",
          r.productsSold ?? "",
          r.cansSold ?? "",
          r.packsSold ?? "",
          r.accountSpendAmount ?? "",
          conv,
          r.fileCount,
          r.uuid,
        ]
          .filter((_, i) => !isClient || i !== BA_NAME_COL)
          .map(esc)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const today = new Date().toISOString().slice(0, 10);
    a.download = `spark-recaps-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // TSV-to-clipboard so kyle can paste straight into a Google Sheet
  // tab (Recap rollup). Same pattern as the Master Tracker.
  const copyForSheets = async () => {
    if (visibleRecaps.length === 0 || recapCopyState !== "idle") return;
    setRecapCopyState("copying");
    const headers = [
      "R-ID",
      "Name",
      "Retailer",
      "State",
      "Date",
      "Request Type",
      "BA Name",
      "BA Type",
      "Status",
      "Engagements",
      "Consumers Sampled",
      "Products Sold",
      "Cans Sold",
      "Packs Sold",
      "Account Spend",
      "Conv %",
      "Files",
      "UUID",
    ];
    const sanitize = (raw: string | number | null | undefined) =>
      (raw ?? "").toString().replace(/\t/g, " ").replace(/\r?\n/g, " ");
    const rows = [
      headers.filter((_, i) => !isClient || i !== BA_NAME_COL).join("\t"),
    ];
    for (const r of visibleRecaps) {
      const conv = conversionStr(r, "");
      rows.push(
        [
          formatShortEntityCode("R", r.uuid),
          r.name,
          r.retailerName,
          r.stateCode ?? "",
          r.date,
          r.requestType ?? "",
          r.baName,
          r.isExternalBa ? "external" : r.baName ? "spark" : "",
          r.approved ? "approved" : "draft",
          r.engagements ?? "",
          r.consumersSampled ?? "",
          r.productsSold ?? "",
          r.cansSold ?? "",
          r.packsSold ?? "",
          r.accountSpendAmount ?? "",
          conv,
          r.fileCount,
          r.uuid,
        ]
          .filter((_, i) => !isClient || i !== BA_NAME_COL)
          .map(sanitize)
          .join("\t"),
      );
    }
    try {
      await navigator.clipboard.writeText(rows.join("\n"));
      setRecapCopyState("copied");
      window.setTimeout(() => setRecapCopyState("idle"), 2000);
    } catch {
      setRecapCopyState("idle");
      showAlert("Couldn't reach the clipboard. Try the CSV download.", "warning");
    }
  };

  return (
    <div
      ref={panelRef}
      className="absolute right-0 top-full mt-2 z-40 w-72 max-w-[calc(100vw-2rem)] flex flex-col gap-1 p-2.5 rounded-2xl"
      style={{
        background: "var(--spark-surface, var(--spark-bg))",
        border: "1px solid var(--spark-border)",
        boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.35))",
      }}
    >
      <div className="flex items-center justify-between px-1 pb-1">
        <span
          className="mono text-[11px]"
          style={{
            letterSpacing: "0.14em",
            color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
          }}
        >
          EXPORT / IMPORT
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs px-2 py-1 rounded-lg cursor-pointer"
          style={ghostBtn}
        >
          Close
        </button>
      </div>
      <LinkedSheetChip />
      <button
        type="button"
        onClick={() => {
          exportCsv();
          onClose();
        }}
        disabled={visibleRecaps.length === 0}
        className="px-3 py-2 rounded-xl text-sm font-semibold text-left cursor-pointer"
        style={{
          ...ghostBtn,
          opacity: visibleRecaps.length === 0 ? 0.5 : 1,
        }}
      >
        ↓ Export CSV
        {visibleRecaps.length > 0 ? ` (${visibleRecaps.length})` : ""}
      </button>
      <button
        type="button"
        onClick={() => {
          void copyForSheets();
          onClose();
        }}
        disabled={visibleRecaps.length === 0 || recapCopyState === "copying"}
        className="px-3 py-2 rounded-xl text-sm font-semibold text-left cursor-pointer"
        style={ghostBtn}
      >
        {recapCopyState === "copied"
          ? `✓ Copied (${visibleRecaps.length})`
          : "Copy for Sheets"}
      </button>
      <ExportReceiptsButton variant="ghost" />
      <ImportConnecteamButton variant="ghost" />
      <button
        type="button"
        onClick={() => {
          navigate("/imports");
          onClose();
        }}
        className="px-3 py-2 rounded-xl text-sm font-semibold text-left cursor-pointer"
        style={ghostBtn}
      >
        ↑ Import Provider CSV
      </button>
      {!isClient && (
        <button
          type="button"
          onClick={() => {
            navigate("/recaps/templates");
            onClose();
          }}
          className="px-3 py-2 rounded-xl text-sm font-semibold text-left cursor-pointer"
          style={ghostBtn}
        >
          + Build template
        </button>
      )}
    </div>
  );
}
