import React, { Suspense, useEffect, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Check, Copy, Database, Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { ClientSheetSyncConfigQuery } from "@/api/queries/DataPortabilityQueries";
import type { DataPortabilityQueriesClientSheetSyncConfigQuery as SheetConfigType } from "@api/queries/__generated__/DataPortabilityQueriesClientSheetSyncConfigQuery.graphql";
import {
  ExportFullBrandDataPackMutation,
  MintBiFeedTokenMutation,
  RevokeBiFeedTokensMutation,
  SaveClientSheetSyncUrlMutation,
  TriggerClientSheetSyncMutation,
} from "@/api/mutations/DataPortabilityMutations";
import type { DataPortabilityMutationsSaveClientSheetSyncUrlMutation as SaveUrlType } from "@api/mutations/__generated__/DataPortabilityMutationsSaveClientSheetSyncUrlMutation.graphql";
import type { DataPortabilityMutationsTriggerClientSheetSyncMutation as TriggerSyncType } from "@api/mutations/__generated__/DataPortabilityMutationsTriggerClientSheetSyncMutation.graphql";
import type { DataPortabilityMutationsExportFullBrandDataPackMutation as ExportPackType } from "@api/mutations/__generated__/DataPortabilityMutationsExportFullBrandDataPackMutation.graphql";
import type { DataPortabilityMutationsMintBiFeedTokenMutation as MintBiType } from "@api/mutations/__generated__/DataPortabilityMutationsMintBiFeedTokenMutation.graphql";
import type { DataPortabilityMutationsRevokeBiFeedTokensMutation as RevokeBiType } from "@api/mutations/__generated__/DataPortabilityMutationsRevokeBiFeedTokensMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import ErrorBoundary from "@/components/ErrorBoundary";

const META = { color: "var(--spark-text-meta)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "https://api.igniteproductions.co";
  try {
    return new URL(graphql).origin;
  } catch {
    return "https://api.igniteproductions.co";
  }
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function triggerBase64Download(filename: string, mimeType: string, content: string, isBase64: boolean) {
  let blob: Blob;
  if (isBase64) {
    const binary = atob(content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    blob = new Blob([bytes], { type: mimeType });
  } else {
    blob = new Blob([content], { type: mimeType });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const DataSyncInner: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const [fetchKey, setFetchKey] = useState(0);

  const data = useLazyLoadQuery<SheetConfigType>(
    ClientSheetSyncConfigQuery,
    { tenantId },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const cfg = data.clientSheetSyncConfig;

  const [sheetUrl, setSheetUrl] = useState(cfg?.sheetUrl || "");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [packWindow, setPackWindow] = useState<"30" | "90" | "180" | "ytd" | "all">("90");
  const [biToken, setBiToken] = useState<string | null>(null);
  const [biExpires, setBiExpires] = useState<string | null>(null);

  useEffect(() => {
    setSheetUrl(cfg?.sheetUrl || "");
  }, [cfg?.sheetUrl]);

  const [commitSaveUrl, savingUrl] = useMutation<SaveUrlType>(SaveClientSheetSyncUrlMutation);
  const [commitSyncNow, syncing] = useMutation<TriggerSyncType>(TriggerClientSheetSyncMutation);
  const [commitExportPack, exportingPack] = useMutation<ExportPackType>(
    ExportFullBrandDataPackMutation,
  );
  const [commitMintBi, mintingBi] = useMutation<MintBiType>(MintBiFeedTokenMutation);
  const [commitRevokeBi, revokingBi] = useMutation<RevokeBiType>(RevokeBiFeedTokensMutation);

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showAlert(`${label} copied.`, "success");
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showAlert(`Could not copy ${label.toLowerCase()}.`, "warning");
    }
  };

  const handleSaveSheet = (e: React.FormEvent) => {
    e.preventDefault();
    commitSaveUrl({
      variables: { tenantId, sheetUrl: sheetUrl.trim() },
      onCompleted: (res) => {
        const out = res.saveClientSheetSyncUrl;
        showAlert(
          out?.message || (out?.ok ? "Google Sheet URL saved." : "Could not save sheet URL."),
          out?.ok ? "success" : "error",
        );
        if (out?.ok) setFetchKey((k) => k + 1);
      },
      onError: () => showAlert("Could not save Google Sheet URL.", "error"),
    });
  };

  const handleSyncNow = () => {
    commitSyncNow({
      variables: { tenantId, sheetUrl: sheetUrl.trim() || null },
      onCompleted: (res) => {
        const out = res.triggerClientSheetSync;
        showAlert(
          out?.message ||
            (out?.ok
              ? `Synced ${out.tabsSynced} tabs (${out.totalRows} rows) to Google Sheets.`
              : "Google Sheet sync failed."),
          out?.ok ? "success" : "error",
        );
      },
      onError: () => showAlert("Could not trigger Google Sheet sync.", "error"),
    });
  };

  const handleExportDataPack = () => {
    const today = isoDaysAgo(0);
    const startDate =
      packWindow === "all"
        ? null
        : packWindow === "ytd"
          ? `${new Date().getFullYear()}-01-01`
          : isoDaysAgo(Number(packWindow));
    const endDate = packWindow === "all" ? null : today;
    const territoryArgs = territoryFilterArgs(scope);

    commitExportPack({
      variables: {
        tenantId,
        startDate,
        endDate,
        ...territoryArgs,
      },
      onCompleted: (res) => {
        const out = res.exportFullBrandDataPack;
        if (!out?.ok || !out.content) {
          showAlert(out?.message || "Could not export Brand Data Pack.", "error");
          return;
        }
        triggerBase64Download(
          out.filename || "spark-brand-data-pack.xlsx",
          out.mimeType ||
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          out.content,
          Boolean(out.isBase64),
        );
        showAlert(
          `Downloaded Full Brand Data Pack (${out.totalRows.toLocaleString("en-US")} rows).`,
          "success",
        );
      },
      onError: () => showAlert("Could not export Brand Data Pack.", "error"),
    });
  };

  const handleMintBi = () => {
    const rotating = Boolean(biToken);
    commitMintBi({
      variables: { tenantId, revokePrevious: rotating },
      onCompleted: (res) => {
        const out = res.mintBiFeedToken;
        if (!out?.ok || !out.token) {
          showAlert(out?.message || "Could not mint BI CSV feed token.", "error");
          return;
        }
        setBiToken(out.token);
        setBiExpires(out.expiresAt || null);
        showAlert(
          out.message ||
            (rotating
              ? "Previous BI feed links revoked and new links generated."
              : "Signed read-only BI CSV feed links generated."),
          "success",
        );
      },
      onError: () => showAlert("Could not mint BI CSV feed token.", "error"),
    });
  };

  const handleRevokeBi = () => {
    commitRevokeBi({
      variables: { tenantId },
      onCompleted: (res) => {
        const out = res.revokeBiFeedTokens;
        if (!out?.ok) {
          showAlert(out?.message || "Could not revoke BI CSV feed links.", "error");
          return;
        }
        setBiToken(null);
        setBiExpires(null);
        showAlert(
          out.message || "All previously generated BI CSV feed links have been revoked.",
          "success",
        );
      },
      onError: () => showAlert("Could not revoke BI CSV feed links.", "error"),
    });
  };

  const origin = apiOrigin();
  if (!cfg) return null;

  return (
    <section id="data-sync" className="space-y-5">
      {/* 1. Live Google Sheets Sync */}
      <div className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <FileSpreadsheet size={18} className="mt-0.5 shrink-0" style={META} />
            <div>
              <h2 className="text-lg font-semibold m-0">
                Live Google Sheets Sync ({cfg.availableTabs.length} Tabs)
              </h2>
              <p className="text-sm mt-0.5 m-0" style={META}>
                Share a Google Sheet as Editor with the Spark sync account below, paste the URL, and push clean client-safe tabs on demand.
              </p>
            </div>
          </div>
          {cfg.configured ? (
            <span className="chip chip-sm chip-lime">Connected</span>
          ) : null}
        </div>

        <div className="space-y-1.5 text-xs">
          <span className="font-medium" style={META}>
            Step 1 — Share your Google Sheet (Editor access) with:
          </span>
          <div className="flex items-center gap-2">
            <code
              className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg text-xs"
              style={FIELD_STYLE}
            >
              {cfg.serviceAccountEmail}
            </code>
            <button
              type="button"
              onClick={() =>
                void copyText("sa-email", cfg.serviceAccountEmail, "Service account email")
              }
              className="spark-btn-ghost !py-2 !px-3 !text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedKey === "sa-email" ? <Check size={12.5} /> : <Copy size={12.5} />}
              <span>{copiedKey === "sa-email" ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveSheet} className="space-y-2 text-xs">
          <span className="font-medium" style={META}>
            Step 2 — Paste your Google Sheet URL:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              className="flex-1 min-w-[220px] rounded-lg px-3 py-2 text-xs"
              style={FIELD_STYLE}
            />
            <button
              type="submit"
              disabled={savingUrl}
              className="spark-btn-ghost !py-2 !px-3 !text-xs font-semibold cursor-pointer"
            >
              {savingUrl ? "Saving…" : "Save Sheet"}
            </button>
            <button
              type="button"
              disabled={syncing || !sheetUrl.trim()}
              onClick={handleSyncNow}
              className="rounded-lg px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={PRIMARY_BTN}
            >
              <RefreshCw size={12.5} className={syncing ? "animate-spin" : ""} />
              <span>
                {syncing ? `Syncing ${cfg.availableTabs.length} tabs…` : "Sync Now"}
              </span>
            </button>
          </div>
        </form>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {cfg.availableTabs.map((tab) => (
            <span key={tab} className="chip chip-sm chip-muted">
              {tab}
            </span>
          ))}
        </div>
      </div>

      {/* 2. 1-Click Full Brand Data Pack (.xlsx) */}
      <div className="spark-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold m-0">Full Brand Data Pack (.xlsx)</h2>
            <p className="text-sm mt-0.5 m-0" style={META}>
              Download all {cfg.datasets.length} clean client-safe datasets (
              {cfg.datasets.map((d) => d.label).join(", ")}) in one Excel workbook.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Data pack date window"
              value={packWindow}
              onChange={(e) => setPackWindow(e.target.value as typeof packWindow)}
              className="rounded-lg px-2.5 py-2 text-xs"
              style={FIELD_STYLE}
            >
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="180">Last 6 months</option>
              <option value="ytd">Year to date</option>
              <option value="all">All time</option>
            </select>
            <button
              type="button"
              disabled={exportingPack}
              onClick={handleExportDataPack}
              className="rounded-lg px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={PRIMARY_BTN}
            >
              <Download size={13} />
              <span>{exportingPack ? "Building .xlsx…" : "Download .xlsx Data Pack"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. Read-Only BI CSV Feeds */}
      <div className="spark-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database size={18} className="mt-0.5 shrink-0" style={META} />
            <div>
              <h2 className="text-lg font-semibold m-0">
                Read-Only BI CSV Feeds (Sheets, Looker Studio, Power BI, Tableau)
              </h2>
              <p className="text-sm mt-0.5 m-0" style={META}>
                Mint signed, read-only CSV feed URLs (rotate or revoke anytime) for live spreadsheet formulas like{" "}
                <code className="text-xs">=IMPORTDATA(&quot;...&quot;)</code> or BI dashboards. Zero worker or shopper PII.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              disabled={mintingBi || revokingBi}
              onClick={handleMintBi}
              className="spark-btn-ghost !py-2 !px-3.5 !text-xs font-semibold cursor-pointer"
            >
              {mintingBi ? "Generating…" : biToken ? "Rotate signed links" : "Generate BI feed links"}
            </button>
            <button
              type="button"
              disabled={mintingBi || revokingBi}
              onClick={handleRevokeBi}
              className="spark-btn-ghost !py-2 !px-3 !text-xs cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
              title="Immediately invalidate every previously generated BI CSV feed link for this brand"
            >
              {revokingBi ? "Revoking…" : "Revoke active links"}
            </button>
          </div>
        </div>

        {biExpires ? (
          <p className="text-xs tab-num m-0" style={META}>
            Active signed feed token expires {biExpires.slice(0, 10)}.
          </p>
        ) : null}

        <div className="divide-y divide-[var(--spark-border)]">
          {cfg.datasets.map((ds) => {
            const fullUrl = biToken
              ? `${origin}${ds.urlPath}?token=${encodeURIComponent(biToken)}`
              : `${origin}${ds.urlPath}`;
            const importFormula = `=IMPORTDATA("${fullUrl}")`;
            return (
              <div
                key={ds.key}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold m-0">{ds.label}</p>
                  <p className="m-0 mt-0.5" style={META}>
                    {ds.description}
                  </p>
                  <p className="mono text-[11px] truncate mt-1 m-0" style={META} title={fullUrl}>
                    {fullUrl}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!biToken}
                    onClick={() => void copyText(`url-${ds.key}`, fullUrl, `${ds.label} CSV URL`)}
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer disabled:opacity-45"
                  >
                    {copiedKey === `url-${ds.key}` ? "Copied" : "Copy URL"}
                  </button>
                  <button
                    type="button"
                    disabled={!biToken}
                    onClick={() =>
                      void copyText(
                        `fn-${ds.key}`,
                        importFormula,
                        `${ds.label} IMPORTDATA formula`,
                      )
                    }
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer disabled:opacity-45"
                  >
                    {copiedKey === `fn-${ds.key}` ? "Copied" : "Copy =IMPORTDATA"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const DataSyncPanel: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  if (!tenantId) return null;
  return (
    <ErrorBoundary
      key={String(tenantId)}
      fallback={
        <div className="spark-card p-5 text-sm" style={META}>
          Could not load Data Portability &amp; Sync settings.
        </div>
      }
    >
      <Suspense
        fallback={
          <div
            aria-busy="true"
            aria-label="Loading data sync settings"
            className="space-y-5"
          >
            <div className="spark-card p-5 space-y-3">
              <div className="skeleton-block h-5 w-56 rounded" />
              <div className="skeleton-block h-3.5 w-96 max-w-full rounded" />
              <div className="skeleton-block h-9 w-full rounded-lg" />
              <div className="skeleton-block h-9 w-full rounded-lg" />
            </div>
            <div className="spark-card p-5 flex items-center justify-between gap-3 flex-wrap">
              <div className="space-y-2 flex-1 min-w-[200px]">
                <div className="skeleton-block h-5 w-48 rounded" />
                <div className="skeleton-block h-3.5 w-80 max-w-full rounded" />
              </div>
              <div className="skeleton-block h-9 w-44 rounded-lg shrink-0" />
            </div>
          </div>
        }
      >
        <DataSyncInner tenantId={String(tenantId)} />
      </Suspense>
    </ErrorBoundary>
  );
};

export default DataSyncPanel;
