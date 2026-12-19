import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import PreviewDataBadge from "@/shared/PreviewDataBadge";
import { useAlertStore } from "@/store/alertStore";
import {
  fetchFieldMarkets,
  runWorkspacePreview,
  saveFieldMarkets,
  type FieldMarketRow,
} from "./adminOpsClient";

interface Props {
  tenantId: string;
  brandName?: string;
}

function slugKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const WorkspacePreviewAndMarketsPanel: React.FC<Props> = ({
  tenantId,
  brandName,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);

  // Preview launcher state
  const [previewBusy, setPreviewBusy] = useState<"seed" | "purge" | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  // Regional markets & managers state
  const [markets, setMarkets] = useState<FieldMarketRow[]>([]);
  const [loadingMarkets, setLoadingMarkets] = useState(true);
  const [savingMarkets, setSavingMarkets] = useState(false);
  const [marketsError, setMarketsError] = useState<string | null>(null);

  const loadMarkets = useCallback(async () => {
    setLoadingMarkets(true);
    setMarketsError(null);
    try {
      const rows = await fetchFieldMarkets(tenantId);
      setMarkets(rows);
    } catch (err) {
      setMarketsError(
        err instanceof Error ? err.message : "Could not load regional markets.",
      );
    } finally {
      setLoadingMarkets(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadMarkets();
  }, [loadMarkets]);

  const handlePreview = async (mode: "seed" | "purge") => {
    setPreviewBusy(mode);
    setPreviewNote(null);
    try {
      const res = await runWorkspacePreview({ tenantId, mode, apply: true });
      if (mode === "seed") {
        const msg = `Preview data ready for ${brandName || res.tenant} (zero outbound emails or alerts sent).`;
        setPreviewNote(msg);
        showAlert(msg, "success");
      } else {
        const removed = Object.values(res.counts ?? {}).reduce(
          (sum, val) => sum + (Number.isFinite(val) ? val : 0),
          0,
        );
        const msg =
          removed > 0
            ? `Cleared ${removed} preview record${removed === 1 ? "" : "s"} for ${brandName || res.tenant}.`
            : `No preview records left to clear for ${brandName || res.tenant}.`;
        setPreviewNote(msg);
        showAlert(msg, "success");
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Preview action failed.";
      setPreviewNote(msg);
      showAlert(msg, "error");
    } finally {
      setPreviewBusy(null);
    }
  };

  const handleAddMarket = () => {
    setMarkets((prev) => [
      ...prev,
      {
        key: "",
        label: "",
        managerName: "",
        managerEmail: "",
        managerPhone: "",
      },
    ]);
  };

  const handleUpdateMarket = (
    idx: number,
    field: keyof FieldMarketRow,
    value: string,
  ) => {
    setMarkets((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [field]: value };
        if (field === "label" && !row.key) {
          next.key = slugKey(value);
        }
        return next;
      }),
    );
  };

  const handleRemoveMarket = (idx: number) => {
    setMarkets((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveMarkets = async () => {
    setSavingMarkets(true);
    setMarketsError(null);
    try {
      const cleaned = markets
        .map((row) => ({
          ...row,
          label: row.label.trim(),
          key: slugKey(row.key || row.label),
          managerName: row.managerName.trim(),
          managerEmail: row.managerEmail.trim(),
          managerPhone: row.managerPhone.trim(),
        }))
        .filter((row) => row.label && row.key);
      const saved = await saveFieldMarkets(tenantId, cleaned);
      setMarkets(saved);
      showAlert("Saved regional markets & manager roster.", "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not save regional markets.";
      setMarketsError(msg);
      showAlert(msg, "error");
    } finally {
      setSavingMarkets(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="admin-workspace-ops-panels">
      {/* Preview data launcher */}
      <section className="spark-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold m-0 text-spark-text">
                Client review preview data
              </h3>
              <PreviewDataBadge />
            </div>
            <p className="text-xs m-0 text-spark-meta max-w-xl">
              Populate or clear sample campaign plans, upcoming activations, goals, and weekly takeaways for client walkthroughs. Runs with all outbound emails, texts, and sheets suppressed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SparkPrimaryButton
              type="button"
              data-testid="seed-preview-data-btn"
              disabled={previewBusy !== null}
              onClick={() => void handlePreview("seed")}
            >
              {previewBusy === "seed" ? "Seeding…" : "Seed preview data"}
            </SparkPrimaryButton>
            <SparkGhostButton
              type="button"
              data-testid="clear-preview-data-btn"
              disabled={previewBusy !== null}
              onClick={() => void handlePreview("purge")}
            >
              {previewBusy === "purge" ? "Clearing…" : "Clear preview data"}
            </SparkGhostButton>
          </div>
        </div>
        {previewNote ? (
          <p className="text-xs m-0 text-spark-meta" role="status">
            {previewNote}
          </p>
        ) : null}
      </section>

      {/* Regional Field Marketing markets & manager roster editor */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold m-0 text-spark-text">
              Regional markets &amp; manager roster
            </h3>
            <p className="text-xs m-0 text-spark-meta max-w-xl">
              Configure regional markets and optional manager contacts used on Field Marketing boards and walk-up market pickers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SparkGhostButton type="button" onClick={handleAddMarket}>
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
              Add market
            </SparkGhostButton>
            <SparkPrimaryButton
              type="button"
              data-testid="save-field-markets-btn"
              disabled={savingMarkets || loadingMarkets}
              onClick={() => void handleSaveMarkets()}
            >
              {savingMarkets ? "Saving…" : "Save markets"}
            </SparkPrimaryButton>
          </div>
        </div>

        {marketsError ? (
          <p
            role="alert"
            className="text-xs m-0 font-medium"
            style={{ color: "var(--spark-flag-ink, #a8340f)" }}
          >
            {marketsError}
          </p>
        ) : null}

        {loadingMarkets ? (
          <div className="skeleton-block h-16 rounded-xl" />
        ) : markets.length === 0 ? (
          <p className="text-xs m-0 text-spark-meta">
            No custom markets saved yet. Add a market to customize regional filters and contacts.
          </p>
        ) : (
          <div className="space-y-2.5">
            {markets.map((row, idx) => (
              <div
                key={`${idx}-${row.key}`}
                className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1.1fr_1fr_auto] gap-2 items-center rounded-xl border border-spark-border bg-spark-surface-2 p-2.5"
              >
                <input
                  type="text"
                  aria-label={`Market label ${idx + 1}`}
                  placeholder="Market label (e.g. Midwest)"
                  value={row.label}
                  onChange={(e) => handleUpdateMarket(idx, "label", e.target.value)}
                  className="rounded-lg border border-spark-border bg-spark-surface px-2.5 py-1.5 text-xs text-spark-text placeholder:text-spark-meta"
                />
                <input
                  type="text"
                  aria-label={`Manager name ${idx + 1}`}
                  placeholder="Manager name (optional)"
                  value={row.managerName}
                  onChange={(e) => handleUpdateMarket(idx, "managerName", e.target.value)}
                  className="rounded-lg border border-spark-border bg-spark-surface px-2.5 py-1.5 text-xs text-spark-text placeholder:text-spark-meta"
                />
                <input
                  type="email"
                  aria-label={`Manager email ${idx + 1}`}
                  placeholder="Manager email (optional)"
                  value={row.managerEmail}
                  onChange={(e) => handleUpdateMarket(idx, "managerEmail", e.target.value)}
                  className="rounded-lg border border-spark-border bg-spark-surface px-2.5 py-1.5 text-xs text-spark-text placeholder:text-spark-meta"
                />
                <input
                  type="tel"
                  aria-label={`Manager phone ${idx + 1}`}
                  placeholder="Phone (optional)"
                  value={row.managerPhone}
                  onChange={(e) => handleUpdateMarket(idx, "managerPhone", e.target.value)}
                  className="rounded-lg border border-spark-border bg-spark-surface px-2.5 py-1.5 text-xs text-spark-text placeholder:text-spark-meta"
                />
                <button
                  type="button"
                  aria-label={`Remove market ${row.label || idx + 1}`}
                  onClick={() => handleRemoveMarket(idx)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-spark-border bg-spark-surface text-spark-meta hover:text-spark-text"
                >
                  <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default WorkspacePreviewAndMarketsPanel;
