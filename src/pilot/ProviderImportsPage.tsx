import React, { Suspense, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { FileSpreadsheet, Upload } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { InkSwitch } from "@/motion/InkSwitch";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { PilotQueriesImportsPageQuery } from "@/api/queries/PilotQueriesImportsPageQuery";
import {
  PilotMutationsCommitCsvImportMutation,
  PilotMutationsPreviewCsvImportMutation,
  PilotMutationsResolveImportRowMutation,
} from "@/api/mutations/PilotProviderImportsMutations";
import type { PilotQueriesImportsPageQuery as ImportsQueryType } from "@/api/queries/__generated__/PilotQueriesImportsPageQuery.graphql";
import type {
  PilotMutationsPreviewCsvImportMutation as PreviewMutationType,
  PilotMutationsPreviewCsvImportMutation$data as PreviewDataType,
} from "@/api/mutations/__generated__/PilotMutationsPreviewCsvImportMutation.graphql";
import type { PilotMutationsCommitCsvImportMutation as CommitMutationType } from "@/api/mutations/__generated__/PilotMutationsCommitCsvImportMutation.graphql";
import type { PilotMutationsResolveImportRowMutation as ResolveRowType } from "@/api/mutations/__generated__/PilotMutationsResolveImportRowMutation.graphql";
import {
  ColumnConfirmPanel,
  StoreMatchNote,
} from "./ImportConfirmPanel";
import {
  confirmedColumnMap,
  duplicateColumnFields,
  parseColumnGuessPayload,
  setGuessField,
  setGuessIncluded,
  storeMatchFromNormalized,
  type ColumnGuess,
  type FieldChoice,
} from "./importConfirm";

const META = { color: "var(--spark-text-meta)" } as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

type PreviewPayload = PreviewDataType["previewProviderCsvImport"];

const ImportsBody: React.FC<{
  fetchKey: string | number;
  refreshKey: number;
  bump: () => void;
}> = ({ fetchKey, refreshKey, bump }) => {
  const data = useLazyLoadQuery<ImportsQueryType>(
    PilotQueriesImportsPageQuery,
    {},
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const ws = data?.workspaceOverview;
  const imp = data?.providerImportWorkspace;

  const [commitPreview, previewing] = useMutation<PreviewMutationType>(
    PilotMutationsPreviewCsvImportMutation,
  );
  const [commitImport, committing] = useMutation<CommitMutationType>(
    PilotMutationsCommitCsvImportMutation,
  );
  const [commitResolveRow] = useMutation<ResolveRowType>(
    PilotMutationsResolveImportRowMutation,
  );

  const [providerUuid, setProviderUuid] = useState(
    ws?.viewerProviderUuid ?? ws?.providers[0]?.uuid ?? "",
  );
  const [presetKey, setPresetKey] = useState("agency_fieldpulse");
  const [savedMappingUuid, setSavedMappingUuid] = useState("");
  const [saveMappingName, setSaveMappingName] = useState("");
  const [isHistorical, setIsHistorical] = useState(false);
  const [filename, setFilename] = useState("agency_recaps.csv");
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [guesses, setGuesses] = useState<ColumnGuess[]>([]);
  const [fieldChoices, setFieldChoices] = useState<FieldChoice[]>([]);
  const fieldClash = duplicateColumnFields(guesses).length > 0;
  const dropPreview = () => {
    setPreview(null);
    setGuesses([]);
    setFieldChoices([]);
  };
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Row resolution selections
  const [selectedRetailerByRow, setSelectedRetailerByRow] = useState<
    Record<string, string>
  >({});
  const [selectedProductByRow, setSelectedProductByRow] = useState<
    Record<string, string>
  >({});

  const handleFilePick = async (file: File | null) => {
    if (!file) return;
    setFilename(file.name);
    const text = await file.text();
    setCsvText(text);
    dropPreview();
  };

  if (!ws || !imp) {
    return <PanelSkeleton label="Loading provider CSV importer" />;
  }

  const totalImportedRows = imp.recentJobs.reduce(
    (sum, job) => sum + (job.createdCount ?? 0) + (job.updatedCount ?? 0),
    0,
  );

  return (
    <div className="space-y-5 w-full">
      <SparkPageHeader
        eyebrow={`Repeatable Field Ingestion · ${ws.tenantName}`}
        title="Provider CSV Imports & Canonical Visit Alignment"
        support="Zero-write preview, saved agency column templates, idempotent re-uploads, and store/SKU alias matching."
      />

      {/* Fused Import Workspace KPI Band */}
      <div className="spark-kpi-band" data-testid="provider-imports-kpi-band">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Saved mappings
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {imp.savedMappings.length}
            </p>
          </div>
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Pending review rows
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  imp.reviewQueue.length > 0
                    ? "var(--spark-warn-badge-ink)"
                    : "var(--spark-text)",
              }}
            >
              {imp.reviewQueue.length}
            </p>
          </div>
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Recent batches
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {imp.recentJobs.length}
            </p>
          </div>
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Total imported rows
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-ok-ink)" }}
            >
              {totalImportedRows.toLocaleString("en-US")}
            </p>
          </div>
        </div>
      </div>

      {statusBanner && (
        <div
          className="p-3 rounded-xl text-xs font-medium"
          style={OK_BANNER_STYLE}
        >
          {statusBanner}
        </div>
      )}

      {/* Mapping & Preview Panel */}
      <section className="spark-card divide-y divide-[var(--spark-hairline,var(--spark-border))] overflow-hidden">
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="display text-base font-semibold m-0 inline-flex items-center gap-2">
              <Upload size={15} strokeWidth={1.75} style={META} aria-hidden="true" />
              <span>1. Configure &amp; preview upload</span>
            </h2>
            <span className="mono text-xs" style={META}>
              {imp.savedMappings.length} saved mapping
              {imp.savedMappings.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="text-xs space-y-1">
              <span style={META}>Field provider *</span>
              <select
                value={providerUuid}
                disabled={Boolean(ws.viewerProviderUuid)}
                onChange={(e) => {
                  setProviderUuid(e.target.value);
                  dropPreview();
                }}
                className="spark-input w-full px-3 py-2 rounded-lg text-xs"
              >
                <option value="">Select agency…</option>
                {ws.providers.map((p) => (
                  <option key={p.uuid} value={p.uuid}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs space-y-1">
              <span style={META}>Preset format</span>
              <select
                value={presetKey}
                onChange={(e) => {
                  setPresetKey(e.target.value);
                  setSavedMappingUuid("");
                  dropPreview();
                }}
                className="spark-input w-full px-3 py-2 rounded-lg text-xs"
              >
                {imp.presets.map((pr) => (
                  <option key={pr.key} value={pr.key}>
                    {pr.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs space-y-1">
              <span style={META}>Or saved agency mapping</span>
              <select
                value={savedMappingUuid}
                onChange={(e) => {
                  setSavedMappingUuid(e.target.value);
                  dropPreview();
                }}
                className="spark-input w-full px-3 py-2 rounded-lg text-xs"
              >
                <option value="">Use preset / auto-detect</option>
                {imp.savedMappings.map((m) => (
                  <option key={m.uuid} value={m.uuid}>
                    {m.providerName} · {m.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
            <label className="text-xs space-y-1">
              <span style={META}>Upload CSV file</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleFilePick(e.target.files?.[0] ?? null)}
                className="block w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[var(--spark-border)] file:text-xs file:font-semibold file:bg-[var(--spark-surface-2)] file:text-[var(--spark-text)] file:cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              />
            </label>

            <div className="pt-2 md:pt-4">
              <InkSwitch
                checked={isHistorical}
                onChange={setIsHistorical}
                className="text-xs"
                label="Historical backfill (imports recaps for record-keeping while excluding from live rollups)"
              />
            </div>
          </div>

          <label className="block text-xs space-y-1">
            <span style={META}>CSV content (paste or edit directly)</span>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                dropPreview();
              }}
              placeholder="Event_Ref,Demo_Date,Retail_Chain,Store_Num,Street,City,State,SKU_Code,Cans_Sampled,Units_Sold"
              className="spark-input w-full p-3 rounded-lg text-xs mono"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={previewing || !providerUuid || !csvText.trim()}
              onClick={() => {
                commitPreview({
                  variables: {
                    providerUuid,
                    csvText,
                    mappingUuid: savedMappingUuid || null,
                    presetKey: savedMappingUuid ? null : presetKey,
                    columnMapJson: null,
                    confirmColumnMap: false,
                  },
                  onCompleted: (r) => {
                    const next = r.previewProviderCsvImport;
                    const parsed = parseColumnGuessPayload(next?.columnGuessesJson);
                    setGuesses(parsed.guesses);
                    setFieldChoices(parsed.fields);
                    setPreview(next);
                  },
                });
              }}
              className="spark-btn-primary !px-4 !py-2 !text-xs"
            >
              {previewing ? "Analyzing rows…" : "Preview import (zero writes)"}
            </button>

            {preview && (
              <>
                <input
                  value={saveMappingName}
                  onChange={(e) => setSaveMappingName(e.target.value)}
                  placeholder="Optional: save mapping as…"
                  className="spark-input px-3 py-2 rounded-lg text-xs"
                />
                <button
                  type="button"
                  disabled={committing || fieldClash}
                  onClick={() => {
                    const confirmed = confirmedColumnMap(guesses);
                    const useConfirm = guesses.length > 0;
                    commitImport({
                      variables: {
                        providerUuid,
                        csvText,
                        filename,
                        mappingUuid: useConfirm ? null : savedMappingUuid || null,
                        presetKey: useConfirm || savedMappingUuid ? null : presetKey,
                        columnMapJson: useConfirm ? JSON.stringify(confirmed) : null,
                        confirmColumnMap: useConfirm,
                        saveMappingName: saveMappingName.trim() || null,
                        isHistorical,
                      },
                      onCompleted: (r) => {
                        if (r.commitProviderCsvImport.ok) {
                          setStatusBanner(
                            `Committed import job ${r.commitProviderCsvImport.targetUuid ?? ""}.`,
                          );
                          setPreview(null);
                          setGuesses([]);
                          bump();
                        } else {
                          setStatusBanner(
                            r.commitProviderCsvImport.error ?? "Commit failed.",
                          );
                        }
                      },
                    });
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-45"
                  style={OK_BANNER_STYLE}
                >
                  {committing ? "Committing…" : "Commit valid rows"}
                </button>
              </>
            )}
          </div>
        </div>

        {preview && (
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap gap-3 text-xs mono tab-num">
              <span>Total: {preview.totalRows}</span>
              <span style={{ color: "var(--spark-ok-ink)" }}>
                New: {preview.createdCount}
              </span>
              <span style={{ color: "var(--spark-info-ink)" }}>
                Updated: {preview.updatedCount}
              </span>
              <span>Unchanged: {preview.unchangedCount}</span>
              <span style={{ color: "var(--spark-warn-badge-ink)" }}>
                Needs review: {preview.reviewCount}
              </span>
              <span style={{ color: "var(--spark-flag-ink, #ef5a2a)" }}>
                Errors: {preview.errorCount}
              </span>
            </div>
            <ColumnConfirmPanel
              guesses={guesses}
              fields={fieldChoices}
              onToggle={(header, included) =>
                setGuesses((current) => setGuessIncluded(current, header, included))
              }
              onField={(header, field) =>
                setGuesses((current) =>
                  setGuessField(current, header, field, fieldChoices),
                )
              }
            />
            {guesses.length > 0 ? (
              <button
                type="button"
                disabled={previewing || fieldClash}
                onClick={() => {
                  commitPreview({
                    variables: {
                      providerUuid,
                      csvText,
                      mappingUuid: null,
                      presetKey: null,
                      columnMapJson: JSON.stringify(confirmedColumnMap(guesses)),
                      confirmColumnMap: true,
                    },
                    onCompleted: (r) => setPreview(r.previewProviderCsvImport),
                  });
                }}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-45"
              >
                {previewing ? "Updating preview…" : "Update preview with these columns"}
              </button>
            ) : null}

            {/* Mobile stacked preview rows */}
            <div className="md:hidden space-y-2 max-h-72 overflow-y-auto">
              {preview.rows.map((r) => (
                <div
                  key={r.rowNumber}
                  className="rounded-lg p-3 space-y-1 text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono font-semibold">Row #{r.rowNumber}</span>
                    <span className="mono font-semibold">{r.status}</span>
                  </div>
                  <div className="mono" style={META}>
                    {r.errorCode || "ok"}
                  </div>
                  <div>
                    {r.message || "Ready to import"}
                    <StoreMatchNote
                      match={storeMatchFromNormalized(r.normalizedRowJson)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto max-h-72">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr style={META}>
                    <th className="py-1.5 pr-3">Row #</th>
                    <th className="py-1.5 pr-3">Status</th>
                    <th className="py-1.5 pr-3">Code</th>
                    <th className="py-1.5">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr
                      key={r.rowNumber}
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <td className="py-1.5 pr-3 mono">{r.rowNumber}</td>
                      <td className="py-1.5 pr-3 mono font-semibold">{r.status}</td>
                      <td className="py-1.5 pr-3 mono" style={META}>
                        {r.errorCode || "ok"}
                      </td>
                      <td className="py-1.5">
                        {r.message || "Ready to import"}
                        <StoreMatchNote
                          match={storeMatchFromNormalized(r.normalizedRowJson)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Uncertain Store / SKU Review Queue */}
      {imp.reviewQueue.length > 0 && (
        <section className="spark-card divide-y divide-[var(--spark-hairline,var(--spark-border))] overflow-hidden">
          <div className="px-5 py-4 space-y-1">
            <h2
              className="display text-base font-semibold m-0"
              style={{ color: "var(--spark-warn-badge-ink)" }}
            >
              Uncertain store &amp; SKU match queue ({imp.reviewQueue.length})
            </h2>
            <p className="text-xs m-0" style={META}>
              Resolve once and save alias so future provider CSV uploads match automatically without re-uploading the whole file.
            </p>
          </div>
          {imp.reviewQueue.map((row) => {
            const rowKey = row.rowUuid ?? String(row.rowNumber);
            return (
              <div
                key={rowKey}
                className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold">
                    Row #{row.rowNumber} · {row.errorCode}
                  </div>
                  <div style={META}>{row.message}</div>
                  <StoreMatchNote
                    match={storeMatchFromNormalized(row.normalizedRowJson)}
                    onPick={(retailerId) =>
                      setSelectedRetailerByRow((prev) => ({
                        ...prev,
                        [rowKey]: retailerId,
                      }))
                    }
                  />
                </div>
                {row.rowUuid && ws.canEditBrandOps && (
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                    <select
                      value={selectedRetailerByRow[rowKey] ?? ""}
                      onChange={(e) =>
                        setSelectedRetailerByRow((prev) => ({
                          ...prev,
                          [rowKey]: e.target.value,
                        }))
                      }
                      aria-label={`Map store for row ${row.rowNumber}`}
                      className="spark-input px-2.5 py-1.5 rounded-lg text-xs"
                    >
                      <option value="">Map store (optional)…</option>
                      {ws.stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.subtitle})
                        </option>
                      ))}
                    </select>
                    <select
                      value={selectedProductByRow[rowKey] ?? ""}
                      onChange={(e) =>
                        setSelectedProductByRow((prev) => ({
                          ...prev,
                          [rowKey]: e.target.value,
                        }))
                      }
                      aria-label={`Map SKU for row ${row.rowNumber}`}
                      className="spark-input px-2.5 py-1.5 rounded-lg text-xs"
                    >
                      <option value="">Map SKU (optional)…</option>
                      {ws.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const rId = selectedRetailerByRow[rowKey];
                        const pId = selectedProductByRow[rowKey];
                        commitResolveRow({
                          variables: {
                            rowUuid: row.rowUuid as string,
                            retailerId: rId ? Number(rId) : null,
                            confirmedStoreNumber: null,
                            confirmedAddress: null,
                            confirmedCity: null,
                            confirmedState: null,
                            saveStoreAlias: Boolean(rId),
                            productId: pId ? Number(pId) : null,
                            saveProductAlias: Boolean(pId),
                          },
                          onCompleted: (res) => {
                            if (res.resolveProviderImportRow.ok) {
                              setStatusBanner(
                                "Resolved uncertain row & saved alias.",
                              );
                              bump();
                            }
                          },
                        });
                      }}
                      className="spark-btn-primary !px-3 !py-1.5 !text-xs"
                    >
                      Save alias &amp; retry row
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Import History */}
      <section className="spark-card divide-y divide-[var(--spark-hairline,var(--spark-border))] overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between gap-2">
          <h2 className="display text-base font-semibold m-0 inline-flex items-center gap-2">
            <FileSpreadsheet size={15} strokeWidth={1.75} style={META} aria-hidden="true" />
            <span>Recent import runs</span>
          </h2>
          <span className="mono text-xs tab-num" style={META}>
            {imp.recentJobs.length} run{imp.recentJobs.length === 1 ? "" : "s"}
          </span>
        </div>
        {imp.recentJobs.length === 0 ? (
          <p className="px-5 py-4 text-xs m-0" style={META}>
            No CSV import runs committed yet.
          </p>
        ) : (
          <>
            {/* Mobile stacked import batch cards */}
            <div
              data-testid="provider-imports-mobile-cards"
              className="md:hidden divide-y divide-[var(--spark-hairline,var(--spark-border))]"
            >
              {imp.recentJobs.map((j) => (
                <article key={j.uuid} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate m-0">
                        {j.providerName}
                        {j.isHistorical ? " (historical)" : ""}
                      </p>
                      <p className="mono text-xs truncate m-0 mt-0.5" style={META}>
                        {j.filename}
                      </p>
                    </div>
                    <span
                      className="shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold mono whitespace-nowrap"
                      style={
                        j.errorCount > 0
                          ? {
                              background: "rgba(239,90,42,0.14)",
                              color: "var(--spark-flag-ink, #ef5a2a)",
                            }
                          : j.reviewCount > 0
                            ? {
                                background: "var(--spark-warn-badge-bg)",
                                color: "var(--spark-warn-badge-ink)",
                              }
                            : {
                                background: "var(--spark-ok-bg)",
                                color: "var(--spark-ok-ink)",
                              }
                      }
                    >
                      {j.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className="rounded-lg px-2.5 py-1.5"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <span className="block text-xs" style={META}>
                        New / Updated / Same
                      </span>
                      <span className="block mono tab-num font-semibold mt-0.5">
                        +{j.createdCount} / ~{j.updatedCount} / ={j.unchangedCount}
                      </span>
                    </div>
                    <div
                      className="rounded-lg px-2.5 py-1.5"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <span className="block text-xs" style={META}>
                        Review / Errors
                      </span>
                      <span className="block mono tab-num font-semibold mt-0.5">
                        {j.reviewCount} / {j.errorCount}
                      </span>
                    </div>
                  </div>
                  <p className="mono text-xs tab-num m-0" style={META}>
                    Imported {j.createdAt.slice(0, 16).replace("T", " ")}
                  </p>
                </article>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    style={{
                      ...META,
                      background: "var(--spark-surface-subtle, var(--spark-surface))",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th className="py-2.5 px-5 font-semibold">Provider</th>
                    <th className="py-2.5 pr-3 font-semibold">File</th>
                    <th className="py-2.5 pr-3 font-semibold">Status</th>
                    <th className="py-2.5 pr-3 font-semibold">Created / Updated / Unchanged</th>
                    <th className="py-2.5 pr-3 font-semibold">Review / Errors</th>
                    <th className="py-2.5 pr-5 text-right font-semibold">Imported</th>
                  </tr>
                </thead>
                <tbody>
                  {imp.recentJobs.map((j) => (
                    <tr
                      key={j.uuid}
                      style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                    >
                      <td className="py-2.5 px-5 font-medium">
                        {j.providerName}
                        {j.isHistorical ? " (historical)" : ""}
                      </td>
                      <td className="py-2.5 pr-3 mono">{j.filename}</td>
                      <td className="py-2.5 pr-3 mono">{j.status}</td>
                      <td className="py-2.5 pr-3 mono tab-num">
                        +{j.createdCount} / ~{j.updatedCount} / ={j.unchangedCount}
                      </td>
                      <td className="py-2.5 pr-3 mono tab-num">
                        {j.reviewCount} / {j.errorCount}
                      </td>
                      <td className="py-2.5 pr-5 text-right mono tab-num" style={META}>
                        {j.createdAt.slice(0, 16).replace("T", " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export const ProviderImportsPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [fetchKey, setFetchKey] = useState(0);
  return (
    <Suspense fallback={<PanelSkeleton label="Loading provider CSV importer" />}>
      <ImportsBody
        key={tenantId ?? "none"}
        fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
        refreshKey={fetchKey}
        bump={() => setFetchKey((k) => k + 1)}
      />
    </Suspense>
  );
};

export default ProviderImportsPage;
