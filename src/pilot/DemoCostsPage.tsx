import React, { Suspense, useMemo, useState, useTransition } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  evidenceBadgeMeta,
  formatHonestMoney,
  settlementBadgeMeta,
  type CostEvidenceKind,
  type CostSettlementKind,
} from "./pilotHelpers";
import { ArrowUpRight, Download, Plus, Split, Trash2 } from "lucide-react";
import { PlanGateCallout } from "./PlanGateCallout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { BUDGET_PNL_SUBTABS, REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useAuthStore } from "@/store/authStore";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import PilotPeriodBar from "./PilotPeriodBar";
import { resolvePilotPeriod, type PilotRangeKey } from "./pilotPeriodFilter";
import { PilotQueriesDemoCostsPageQuery } from "@/api/queries/PilotQueriesDemoCostsPageQuery";
import {
  PilotMutationsUpsertAgreementMutation,
  PilotMutationsUpsertCostLineMutation,
} from "@/api/mutations/PilotDemoCostsMutations";
import { PilotMutationsLinkCostEvidenceMutation } from "@/api/mutations/PilotMutationsLinkCostEvidenceMutation";
import { PilotMutationsAllocateSharedCostMutation } from "@/api/mutations/PilotMutationsAllocateSharedCostMutation";
import type { PilotQueriesDemoCostsPageQuery as CostsQueryType } from "@/api/queries/__generated__/PilotQueriesDemoCostsPageQuery.graphql";
import type { PilotMutationsUpsertAgreementMutation as AgreementMutationType } from "@/api/mutations/__generated__/PilotMutationsUpsertAgreementMutation.graphql";
import type { PilotMutationsUpsertCostLineMutation as CostLineMutationType } from "@/api/mutations/__generated__/PilotMutationsUpsertCostLineMutation.graphql";
import type { PilotMutationsLinkCostEvidenceMutation as LinkEvidenceMutationType } from "@/api/mutations/__generated__/PilotMutationsLinkCostEvidenceMutation.graphql";
import type { PilotMutationsAllocateSharedCostMutation as AllocateSharedCostType } from "@/api/mutations/__generated__/PilotMutationsAllocateSharedCostMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN_STYLE = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

const FEE_BASE_OPTIONS = [
  { key: "product", label: "Product purchases" },
  { key: "demo_fee", label: "Demo fee" },
  { key: "supplies", label: "Supplies" },
  { key: "travel_parking_tolls", label: "Travel / parking" },
] as const;

const GROUP_BY_LABELS: Record<string, string> = {
  store: "Store",
  program: "Program",
  provider: "Provider",
  month: "Month",
};

function downloadDemoCostsCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const DemoCostsBody: React.FC<{
  scope: ActiveTerritoryScope;
  groupBy: string;
  setGroupBy: (g: string) => void;
  periodStart: string | null;
  periodEnd: string | null;
  periodControls: React.ReactNode;
  fetchKey: string | number;
  bump: () => void;
}> = ({
  scope,
  groupBy,
  setGroupBy,
  periodStart,
  periodEnd,
  periodControls,
  fetchKey,
  bump,
}) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const data = useLazyLoadQuery<CostsQueryType>(
    PilotQueriesDemoCostsPageQuery,
    {
      groupBy,
      periodStart,
      periodEnd,
      providerUuid: null,
    },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const ws = data?.workspaceOverview;
  const dash = data?.brandCostDashboard;
  const visits = useMemo(() => {
    const allVisits = data?.canonicalVisits ?? [];
    return scope.active
      ? allVisits.filter((v) =>
          matchesTerritoryScope(scope, {
            market: v.market,
            retailer: v.chainLabel,
            storeLabel: v.storeLabel,
          }),
        )
      : allVisits;
  }, [data?.canonicalVisits, scope]);

  const [commitAgreement, savingAgreement] = useMutation<AgreementMutationType>(
    PilotMutationsUpsertAgreementMutation,
  );
  const [commitCostLine, savingLine] = useMutation<CostLineMutationType>(
    PilotMutationsUpsertCostLineMutation,
  );
  const [commitLinkEvidence, linkingEvidence] =
    useMutation<LinkEvidenceMutationType>(PilotMutationsLinkCostEvidenceMutation);
  const [commitAllocateShared, allocatingShared] =
    useMutation<AllocateSharedCostType>(
      PilotMutationsAllocateSharedCostMutation,
    );
  const [linkingLineUuid, setLinkingLineUuid] = useState<string | null>(null);
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [evidenceLabel, setEvidenceLabel] = useState("Receipt proof");

  // Co-activation shared cost allocation state
  const [splitTotal, setSplitTotal] = useState("");
  const [splitCategory, setSplitCategory] = useState("demo_fee");
  const [splitMode, setSplitMode] = useState<"percentage" | "amount">(
    "percentage",
  );
  const [splitProviderUuid, setSplitProviderUuid] = useState("");
  const [splitDescription, setSplitDescription] = useState("");
  const [splitRows, setSplitRows] = useState<
    Array<{ id: string; visitUuid: string; value: string; customUuid?: boolean }>
  >(() => [
    { id: "row-1", visitUuid: visits[0]?.uuid ?? "", value: "50" },
    { id: "row-2", visitUuid: visits[1]?.uuid ?? "", value: "50" },
  ]);
  const [splitError, setSplitError] = useState<string | null>(null);

  const [agProviderUuid, setAgProviderUuid] = useState(
    ws?.providers[0]?.uuid ?? "",
  );
  const [agName, setAgName] = useState("Standard Retail Rate Card");
  const [agDemoFee, setAgDemoFee] = useState("225.00");
  const [agAdminPct, setAgAdminPct] = useState("10.00");
  const [agBases, setAgBases] = useState<string[]>(["product"]);

  const [lineVisitUuid, setLineVisitUuid] = useState(visits[0]?.uuid ?? "");
  const [lineCat, setLineCat] = useState("demo_fee");
  const [lineAmount, setLineAmount] = useState("");
  const [lineSettlement, setLineSettlement] = useState("invoiced");
  const [lineDesc, setLineDesc] = useState("");
  const [banner, setBanner] = useState<string | null>(null);

  if (!ws || !dash) {
    return (
      <p className="text-sm" style={META}>
        Loading demo costs…
      </p>
    );
  }

  const toggleFeeBase = (base: string) => {
    setAgBases((prev) =>
      prev.includes(base) ? prev.filter((b) => b !== base) : [...prev, base],
    );
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {dash.planGated ? (
        <PlanGateCallout
          title="Actual Demo Costs & Rate Card Reconciliation"
          message={dash.planUpgradeMessage}
          requiredPlan={dash.requiredPlan}
        />
      ) : null}

      {banner && (
        <div
          className="p-3 rounded-lg text-xs font-medium"
          style={OK_BANNER_STYLE}
        >
          {banner}
        </div>
      )}

      {/* Rollup Table */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="display text-lg font-bold">Cost Rollups</h2>
          <div className="flex flex-wrap items-center gap-2">
            {periodControls}
            <div className="pill-group" role="group" aria-label="Group demo costs by">
              {(["store", "program", "provider", "month"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupBy(g)}
                  className={`pill-btn capitalize ${groupBy === g ? "on" : ""}`}
                >
                  By {g}
                </button>
              ))}
            </div>
            {dash.rollups.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  downloadDemoCostsCsv(
                    `demo-costs-${groupBy}-${periodStart || "all"}-to-${periodEnd || "now"}.csv`,
                    [
                      GROUP_BY_LABELS[groupBy] ?? groupBy,
                      "Visits",
                      "Complete Visits",
                      "Incomplete Visits",
                      "Total Brand Cost ($)",
                      "Known Cost ($)",
                      "Supported Cost ($)",
                      "Invoiced ($)",
                      "Paid ($)",
                      "Cost / Sample ($)",
                      "Cost / Observed Unit ($)",
                    ],
                    dash.rollups.map((r) => [
                      r.label,
                      r.visitCount,
                      r.completeVisitCount,
                      r.incompleteVisitCount,
                      r.totalCost ?? "",
                      r.knownTotalCost,
                      r.supportedCost,
                      r.invoicedCost,
                      r.paidCost,
                      r.costPerSample ?? "",
                      r.costPerObservedUnit ?? "",
                    ]),
                  )
                }
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={12.5} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            ) : null}
          </div>
        </div>

        {dash.rollups.length === 0 ? (
          <p className="text-xs" style={META}>
            No canonical visits in range yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={META}>
                  <th className="py-2 pr-3">
                    {GROUP_BY_LABELS[groupBy] ?? groupBy}
                  </th>
                  <th className="py-2 pr-3">Visits (Complete / Incomplete)</th>
                  <th className="py-2 pr-3">Total Brand Cost</th>
                  <th className="py-2 pr-3">Supported Cost</th>
                  <th className="py-2 pr-3">Invoiced / Paid</th>
                  <th className="py-2 pr-3">Cost / Sample</th>
                  <th className="py-2 text-right">Cost / Observed Unit</th>
                </tr>
              </thead>
              <tbody>
                {dash.rollups.map((r) => (
                  <tr
                    key={r.key}
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <td className="py-2.5 pr-3 font-semibold">
                      {groupBy === "store" ? (
                        <button
                          type="button"
                          onClick={() =>
                            openStoreSheet({
                              storeKey: r.key,
                              storeName: r.label,
                              fallbackTitle: r.label,
                            })
                          }
                          className="font-semibold text-left hover:underline cursor-pointer"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {r.label}
                        </button>
                      ) : (
                        r.label
                      )}
                    </td>
                    <td className="py-2.5 pr-3 tab-num">
                      {r.visitCount} ({r.completeVisitCount} ok /{" "}
                      {r.incompleteVisitCount} inc)
                    </td>
                    <td className="py-2.5 pr-3 tab-num font-semibold">
                      {r.totalCost != null
                        ? formatHonestMoney(r.totalCost, {
                            isConfirmedZero: true,
                          })
                        : `${formatHonestMoney(r.knownTotalCost, { isConfirmedZero: true })} + Unknown`}
                    </td>
                    <td
                      className="py-2.5 pr-3 tab-num font-semibold"
                      style={{ color: "var(--spark-ok-ink)" }}
                    >
                      {formatHonestMoney(r.supportedCost, {
                        isConfirmedZero: true,
                      })}
                    </td>
                    <td className="py-2.5 pr-3 tab-num" style={META}>
                      ${r.invoicedCost} / ${r.paidCost}
                    </td>
                    <td className="py-2.5 pr-3 tab-num">
                      {r.costPerSample ? `$${r.costPerSample}` : "Withheld"}
                    </td>
                    <td className="py-2.5 text-right tab-num">
                      {r.costPerObservedUnit
                        ? `$${r.costPerObservedUnit}`
                        : "Withheld"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Finance Controls: Rate Agreement + Add Visit Cost Line */}
      {ws.canEditFinance && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            className="spark-card p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!agProviderUuid) return;
              commitAgreement({
                variables: {
                  providerUuid: agProviderUuid,
                  name: agName.trim(),
                  contractedDemoFee: agDemoFee.trim() || null,
                  includedHours: "4.00",
                  extraHourRate: "45.00",
                  mileageRate: "0.67",
                  adminFeePercent: agAdminPct.trim() || "0.00",
                  adminFeeBases: agBases,
                  taxPercent: "0.00",
                },
                onCompleted: (r) => {
                  if (r.upsertProviderAgreement.ok) {
                    setBanner("Saved provider rate card & admin fee base rules.");
                    bump();
                  } else {
                    setBanner(r.upsertProviderAgreement.error ?? "Save failed.");
                  }
                },
              });
            }}
          >
            <h2 className="display text-base font-bold">
              Provider Rate Card & Fee Base Rules
            </h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <select
                required
                value={agProviderUuid}
                onChange={(e) => setAgProviderUuid(e.target.value)}
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="">Select agency…</option>
                {ws.providers.map((p) => (
                  <option key={p.uuid} value={p.uuid}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                value={agName}
                onChange={(e) => setAgName(e.target.value)}
                placeholder="Agreement name"
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              />
              <label className="space-y-1">
                <span style={META}>Contracted Demo Fee ($)</span>
                <input
                  value={agDemoFee}
                  onChange={(e) => setAgDemoFee(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg tab-num"
                  style={FIELD_STYLE}
                />
              </label>
              <label className="space-y-1">
                <span style={META}>Admin / Service Fee (%)</span>
                <input
                  value={agAdminPct}
                  onChange={(e) => setAgAdminPct(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg tab-num"
                  style={FIELD_STYLE}
                />
              </label>
            </div>
            <div className="text-xs space-y-1">
              <span style={META}>Apply Admin Fee ONLY to Selected Bases:</span>
              <div className="flex flex-wrap gap-3 pt-1">
                {FEE_BASE_OPTIONS.map((opt) => (
                  <label key={opt.key} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={agBases.includes(opt.key)}
                      onChange={() => toggleFeeBase(opt.key)}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={savingAgreement}
              className="px-4 py-2 rounded-lg text-xs font-bold"
              style={PRIMARY_BTN_STYLE}
            >
              Save Agreement Rules
            </button>
          </form>

          <form
            className="spark-card p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!lineVisitUuid) return;
              const trimmedAmt = lineAmount.trim();
              commitCostLine({
                variables: {
                  visitUuid: lineVisitUuid,
                  category: lineCat,
                  sourceType: "invoice_line",
                  amount: trimmedAmt || null,
                  isConfirmedZero: trimmedAmt === "0" || trimmedAmt === "0.00",
                  description: lineDesc.trim(),
                  settlementStatus: lineSettlement,
                  evidenceStatus: null,
                  providerUuid: null,
                },
                onCompleted: (r) => {
                  if (r.upsertBrandCostLine.ok) {
                    setLineAmount("");
                    setLineDesc("");
                    setBanner("Recorded cost line & recomputed visit summary.");
                    bump();
                  } else {
                    setBanner(r.upsertBrandCostLine.error ?? "Failed to save cost line.");
                  }
                },
              });
            }}
          >
            <h2 className="display text-base font-bold">
              Record Brand Cost Line on Visit
            </h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <select
                required
                value={lineVisitUuid}
                onChange={(e) => setLineVisitUuid(e.target.value)}
                className="col-span-2 px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="">Select visit…</option>
                {visits.map((v) => (
                  <option key={v.uuid} value={v.uuid}>
                    {v.storeLabel} · {v.visitDate} ({v.shiftKey})
                  </option>
                ))}
              </select>
              <select
                value={lineCat}
                onChange={(e) => setLineCat(e.target.value)}
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="demo_fee">Demo fee</option>
                <option value="extra_hours">Extra hours</option>
                <option value="product">Product purchase</option>
                <option value="supplies">Supplies</option>
                <option value="travel_parking_tolls">Parking / tolls</option>
                <option value="mileage">Mileage</option>
                <option value="credit_deduction">Credit / deduction (-)</option>
              </select>
              <input
                type="number"
                step="0.01"
                value={lineAmount}
                onChange={(e) => setLineAmount(e.target.value)}
                placeholder="Amount $ (leave blank if unknown)"
                className="px-3 py-2 rounded-lg tab-num"
                style={FIELD_STYLE}
              />
              <select
                value={lineSettlement}
                onChange={(e) => setLineSettlement(e.target.value)}
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="estimated">Estimated</option>
                <option value="invoiced">Invoiced</option>
                <option value="paid">Paid</option>
              </select>
              <input
                value={lineDesc}
                onChange={(e) => setLineDesc(e.target.value)}
                placeholder="Invoice # or note"
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              />
            </div>
            <button
              type="submit"
              disabled={savingLine}
              className="px-4 py-2 rounded-lg text-xs font-bold"
              style={PRIMARY_BTN_STYLE}
            >
              + Add Cost Line
            </button>
          </form>
        </div>
      )}

      {/* Multi-brand / Co-Activation Shared Cost Allocation */}
      {(ws.canEditFinance || ws.isBrandAdmin) && (
        <section className="spark-card p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="display text-base font-bold flex items-center gap-2">
                <Split size={15} aria-hidden="true" />
                <span>Allocate Shared Co-Activation Cost</span>
              </h2>
              <p className="text-xs mt-0.5" style={META}>
                Split a shared demo fee, travel expense, or supply invoice across multiple visits by percentage or exact dollar share. Each brand only ever sees its own allocated cost line.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const count = Math.max(1, splitRows.length);
                if (splitMode === "percentage") {
                  const base = Math.floor((10000 / count)) / 100;
                  const remainder = Number((100 - base * count).toFixed(2));
                  setSplitRows((prev) =>
                    prev.map((row, idx) => ({
                      ...row,
                      value: (idx === 0 ? base + remainder : base).toFixed(2),
                    })),
                  );
                } else {
                  const total = Number.parseFloat(splitTotal);
                  if (!Number.isFinite(total) || total <= 0) return;
                  const cents = Math.round(total * 100);
                  const each = Math.floor(cents / count);
                  const rem = cents - each * count;
                  setSplitRows((prev) =>
                    prev.map((row, idx) => ({
                      ...row,
                      value: ((each + (idx === 0 ? rem : 0)) / 100).toFixed(2),
                    })),
                  );
                }
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
              style={FIELD_STYLE}
            >
              Split evenly
            </button>
          </div>

          <form
            className="space-y-3 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              setSplitError(null);
              const totalNum = Number.parseFloat(splitTotal);
              if (!Number.isFinite(totalNum) || totalNum <= 0) {
                setSplitError("Enter a positive total shared cost amount.");
                return;
              }
              const cleaned = splitRows
                .map((r) => ({
                  visitUuid: r.visitUuid.trim(),
                  num: Number.parseFloat(r.value),
                }))
                .filter((r) => r.visitUuid.length > 0);
              if (cleaned.length < 1) {
                setSplitError("Select or enter at least one target visit UUID.");
                return;
              }
              if (cleaned.some((r) => !Number.isFinite(r.num) || r.num <= 0)) {
                setSplitError(
                  splitMode === "percentage"
                    ? "Every row needs a positive percentage share."
                    : "Every row needs a positive dollar share.",
                );
                return;
              }
              const sum = cleaned.reduce((acc, r) => acc + r.num, 0);
              if (
                splitMode === "percentage" &&
                Math.abs(sum - 100) > 0.02
              ) {
                setSplitError(
                  `Percentages sum to ${sum.toFixed(2)}% — adjust so they total 100.00%.`,
                );
                return;
              }
              if (
                splitMode === "amount" &&
                Math.abs(sum - totalNum) > 0.01
              ) {
                setSplitError(
                  `Allocated amounts sum to $${sum.toFixed(2)} — adjust so they equal $${totalNum.toFixed(2)}.`,
                );
                return;
              }

              const payload = cleaned.map((r) =>
                splitMode === "percentage"
                  ? { visit_uuid: r.visitUuid, percentage: r.num.toFixed(2) }
                  : { visit_uuid: r.visitUuid, amount: r.num.toFixed(2) },
              );

              commitAllocateShared({
                variables: {
                  totalAmount: totalNum.toFixed(2),
                  category: splitCategory,
                  allocationsJson: JSON.stringify(payload),
                  allocationMode: splitMode,
                  description: splitDescription.trim(),
                  providerUuid: splitProviderUuid || null,
                },
                onCompleted: (res, errors) => {
                  const out = res?.allocateSharedVisitCost;
                  if (errors?.length || !out?.ok) {
                    const msg =
                      out?.error ||
                      errors?.[0]?.message ||
                      "Could not allocate shared cost.";
                    setSplitError(msg);
                    return;
                  }
                  setSplitTotal("");
                  setSplitDescription("");
                  setBanner(
                    `Allocated $${totalNum.toFixed(2)} across ${cleaned.length} ${cleaned.length === 1 ? "visit" : "visits"}.`,
                  );
                  bump();
                },
                onError: (err) => {
                  setSplitError(
                    err.message || "Could not allocate shared cost.",
                  );
                },
              });
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={splitTotal}
                onChange={(e) => setSplitTotal(e.target.value)}
                placeholder="Total shared $ (e.g. 450.00)"
                className="px-3 py-2 rounded-lg tab-num"
                style={FIELD_STYLE}
              />
              <select
                aria-label="Shared cost category"
                value={splitCategory}
                onChange={(e) => setSplitCategory(e.target.value)}
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="demo_fee">Demo fee</option>
                <option value="product">Product purchases</option>
                <option value="supplies">Supplies</option>
                <option value="travel_parking_tolls">Travel / parking</option>
                <option value="admin_fee">Admin fee</option>
                <option value="other">Other</option>
              </select>
              <select
                aria-label="Allocation mode"
                value={splitMode}
                onChange={(e) =>
                  setSplitMode(
                    e.target.value === "amount" ? "amount" : "percentage",
                  )
                }
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="percentage">Split by percentage (%)</option>
                <option value="amount">Split by dollar amount ($)</option>
              </select>
              <select
                aria-label="Provider for shared cost"
                value={splitProviderUuid}
                onChange={(e) => setSplitProviderUuid(e.target.value)}
                className="px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              >
                <option value="">Provider (optional)</option>
                {ws.providers.map((p) => (
                  <option key={p.uuid} value={p.uuid}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={splitDescription}
              onChange={(e) => setSplitDescription(e.target.value)}
              placeholder="Shared invoice / co-activation note (e.g. Co-demo split at Whole Foods Austin)"
              className="w-full px-3 py-2 rounded-lg"
              style={FIELD_STYLE}
            />

            <div className="space-y-2">
              {splitRows.map((row, idx) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px_auto] gap-2 items-center"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {visits.length > 0 ? (
                      <select
                        aria-label={`Target visit ${idx + 1}`}
                        value={
                          row.customUuid
                            ? "__custom__"
                            : visits.some((v) => v.uuid === row.visitUuid)
                              ? row.visitUuid
                              : row.visitUuid
                                ? "__custom__"
                                : ""
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setSplitRows((prev) =>
                            prev.map((item) =>
                              item.id === row.id
                                ? val === "__custom__"
                                  ? { ...item, customUuid: true, visitUuid: "" }
                                  : { ...item, customUuid: false, visitUuid: val }
                                : item,
                            ),
                          );
                        }}
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg"
                        style={FIELD_STYLE}
                      >
                        <option value="">Select visit…</option>
                        {visits.map((v) => (
                          <option key={v.uuid} value={v.uuid}>
                            {v.storeLabel} · {v.visitDate}
                          </option>
                        ))}
                        <option value="__custom__">Enter visit UUID manually…</option>
                      </select>
                    ) : null}
                    {visits.length === 0 ||
                    row.customUuid ||
                    (row.visitUuid &&
                      !visits.some((v) => v.uuid === row.visitUuid)) ? (
                      <input
                        type="text"
                        value={row.visitUuid}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSplitRows((prev) =>
                            prev.map((item) =>
                              item.id === row.id
                                ? { ...item, visitUuid: val }
                                : item,
                            ),
                          );
                        }}
                        placeholder="Canonical visit UUID"
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg mono"
                        style={FIELD_STYLE}
                      />
                    ) : null}
                  </div>

                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={row.value}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSplitRows((prev) =>
                        prev.map((item) =>
                          item.id === row.id ? { ...item, value: val } : item,
                        ),
                      );
                    }}
                    placeholder={splitMode === "percentage" ? "%" : "$"}
                    className="px-3 py-2 rounded-lg tab-num"
                    style={FIELD_STYLE}
                  />

                  <button
                    type="button"
                    disabled={splitRows.length <= 1}
                    onClick={() =>
                      setSplitRows((prev) =>
                        prev.length > 1
                          ? prev.filter((item) => item.id !== row.id)
                          : prev,
                      )
                    }
                    aria-label={`Remove split row ${idx + 1}`}
                    className="p-2 rounded-lg cursor-pointer disabled:opacity-35"
                    style={FIELD_STYLE}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            {splitError ? (
              <p
                role="alert"
                className="text-xs font-semibold m-0"
                style={{ color: "var(--spark-orange)" }}
              >
                {splitError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  setSplitRows((prev) => [
                    ...prev,
                    {
                      id: `row-${Date.now()}-${prev.length + 1}`,
                      visitUuid: "",
                      value: "",
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={FIELD_STYLE}
              >
                <Plus size={13} aria-hidden="true" />
                <span>Add visit split</span>
              </button>

              <button
                type="submit"
                disabled={allocatingShared}
                className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                style={PRIMARY_BTN_STYLE}
              >
                {allocatingShared ? "Allocating…" : "Allocate Shared Cost"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Per-Visit Breakdown */}
      <section className="spark-card p-5 space-y-4">
        <h2 className="display text-lg font-bold tab-num">
          Visit-Level Cost Breakdown ({visits.length})
        </h2>
        <div className="space-y-3">
          {visits.map((v) => {
            const setMeta = settlementBadgeMeta(
              (v.settlementStatus as CostSettlementKind) || "estimated",
            );
            const evMeta = evidenceBadgeMeta(
              (v.evidenceStatus as CostEvidenceKind) || "missing",
            );
            return (
              <div key={v.uuid} className="p-4 rounded-xl space-y-2" style={BORDER}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        openStoreSheet({
                          storeKey: v.storeKey,
                          storeName: v.storeLabel,
                          fallbackTitle: v.storeLabel,
                        })
                      }
                      className="font-bold text-sm hover:underline cursor-pointer"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {v.storeLabel}
                    </button>
                    <span className="text-xs ml-2 tab-num" style={META}>
                      {v.visitDate} · {v.primaryProviderName ?? "Direct"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="px-2.5 py-0.5 rounded-md font-semibold"
                      style={{ background: setMeta.bg, color: setMeta.fg }}
                    >
                      {setMeta.label}
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded-md font-semibold"
                      style={{ background: evMeta.bg, color: evMeta.fg }}
                    >
                      {evMeta.label}
                    </span>
                    <span className="tab-num font-bold text-sm">
                      {formatHonestMoney(v.totalCost, {
                        isConfirmedZero: v.totalCost === "0.00",
                        incomplete: v.isCostIncomplete,
                      })}
                    </span>
                  </div>
                </div>

                {v.costLines.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 text-xs">
                    {v.costLines.map((cl) => {
                      const safeEvidences = (cl.evidences ?? []).filter((ev) =>
                        /^https?:\/\//i.test(ev.proofUrl || ""),
                      );
                      const isLinkingHere = linkingLineUuid === cl.uuid;
                      return (
                        <div
                          key={cl.uuid}
                          className="px-3 py-2 rounded-lg space-y-2"
                          style={{
                            ...BORDER,
                            background: "var(--spark-surface-2)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium capitalize">
                                {cl.category.replace(/_/g, " ")}
                              </div>
                              <div className="text-[11px]" style={META}>
                                {cl.sourceType}
                                {cl.hasUnitemizedProof ? " · unitemized slip" : ""}
                              </div>
                            </div>
                            <span className="tab-num font-semibold shrink-0">
                              {formatHonestMoney(cl.amount, {
                                isConfirmedZero: cl.isConfirmedZero,
                              })}
                            </span>
                          </div>

                          {(safeEvidences.length > 0 || ws.canEditFinance) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {safeEvidences.map((ev) => (
                                <a
                                  key={ev.uuid}
                                  href={ev.proofUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium no-underline hover:underline"
                                  style={OK_BANNER_STYLE}
                                  title={`Open ${ev.label}`}
                                >
                                  <span>{ev.label || "Receipt proof"}</span>
                                  {ev.verifiedAmount ? (
                                    <span className="tab-num">
                                      (${ev.verifiedAmount})
                                    </span>
                                  ) : null}
                                  <ArrowUpRight size={11} />
                                </a>
                              ))}
                              {ws.canEditFinance && !isLinkingHere ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLinkingLineUuid(cl.uuid);
                                    setEvidenceUrl("");
                                    setEvidenceLabel("Receipt proof");
                                  }}
                                  className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer"
                                  style={FIELD_STYLE}
                                >
                                  + Link receipt
                                </button>
                              ) : null}
                            </div>
                          )}

                          {isLinkingHere ? (
                            <div className="space-y-1.5 pt-1">
                              <input
                                type="url"
                                value={evidenceUrl}
                                onChange={(e) => setEvidenceUrl(e.target.value)}
                                placeholder="https://… receipt or invoice link"
                                className="w-full px-2 py-1 rounded text-[11px]"
                                style={FIELD_STYLE}
                              />
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={evidenceLabel}
                                  onChange={(e) => setEvidenceLabel(e.target.value)}
                                  placeholder="Label"
                                  className="flex-1 min-w-0 px-2 py-1 rounded text-[11px]"
                                  style={FIELD_STYLE}
                                />
                                <button
                                  type="button"
                                  disabled={
                                    linkingEvidence || !/^https?:\/\//i.test(evidenceUrl.trim())
                                  }
                                  onClick={() => {
                                    commitLinkEvidence({
                                      variables: {
                                        costLineUuid: cl.uuid,
                                        proofUrl: evidenceUrl.trim(),
                                        label: evidenceLabel.trim() || "Receipt proof",
                                        verifiedAmount: cl.amount ?? null,
                                        isItemized: true,
                                      },
                                      onCompleted: (resp) => {
                                        if (resp.linkCostEvidence?.ok) {
                                          setLinkingLineUuid(null);
                                          setEvidenceUrl("");
                                          setBanner("Linked receipt proof to cost line.");
                                          bump();
                                        } else {
                                          setBanner(
                                            resp.linkCostEvidence?.error ??
                                              "Could not link receipt proof.",
                                          );
                                        }
                                      },
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer disabled:opacity-45"
                                  style={PRIMARY_BTN_STYLE}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setLinkingLineUuid(null)}
                                  className="px-2 py-1 rounded text-[11px] cursor-pointer"
                                  style={META}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="text-[11px] flex flex-wrap gap-4 pt-1 tab-num" style={META}>
                  <span>
                    Supported: <strong>${v.supportedCost}</strong>
                  </span>
                  <span>
                    Cost / sample:{" "}
                    <strong>
                      {v.costPerSample ? `$${v.costPerSample}` : "Withheld"}
                    </strong>
                  </span>
                  <span>
                    Cost / observed unit:{" "}
                    <strong>
                      {v.costPerObservedUnit
                        ? `$${v.costPerObservedUnit}`
                        : "Withheld"}
                    </strong>
                  </span>
                  {v.efficiencyWithheldReason && (
                    <span style={{ color: "var(--spark-warn-badge-ink)" }}>
                      {v.efficiencyWithheldReason}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export const DemoCostsPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [groupBy, setGroupBy] = useState("store");
  const [range, setRange] = useState<PilotRangeKey>("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [fetchKey, setFetchKey] = useState(0);
  const [isPending, startTransition] = useTransition();

  const { periodStart, periodEnd } = useMemo(
    () => resolvePilotPeriod(range, customStart, customEnd),
    [range, customStart, customEnd],
  );

  return (
    <div className="space-y-5 max-w-7xl spark-scale">
      <div className="flex flex-wrap items-center gap-2">
        <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Analytics views" />
        <SparkHubTabs tabs={BUDGET_PNL_SUBTABS} ariaLabel="Budget & P&L views" />
      </div>
      <SparkPageHeader
        eyebrow="Brand-visible economics · Never exposes worker pay"
        title="Actual cost per demo & rollups"
        support="Unknown rates stay explicitly marked Unknown (never $0.00). Efficiency metrics withhold until proof and rates are complete."
        action={
          <Link
            to="/finance-queue"
            className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
            style={{
              background: "rgba(239,90,42,0.12)",
              color: "var(--spark-flag-ink, #ef5a2a)",
              border: "1px solid rgba(239,90,42,0.4)",
            }}
          >
            Finance exception queue
            <ArrowUpRight size={14} strokeWidth={1.75} />
          </Link>
        }
      />
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => startTransition(() => setMode("national"))}
      />
      {isPending ? <div className="spark-transition-hairline" aria-hidden="true" /> : null}
      <div className={isPending ? "spark-pending-dim" : undefined}>
        <Suspense fallback={<PanelSkeleton label="Loading demo costs" />}>
          <DemoCostsBody
            key={tenantId ?? "none"}
            scope={scope}
            groupBy={groupBy}
            setGroupBy={(g) => startTransition(() => setGroupBy(g))}
            periodStart={periodStart}
            periodEnd={periodEnd}
            periodControls={
              <PilotPeriodBar
                range={range}
                onRangeChange={(next) => startTransition(() => setRange(next))}
                customStart={customStart}
                onCustomStartChange={(v) => startTransition(() => setCustomStart(v))}
                customEnd={customEnd}
                onCustomEndChange={(v) => startTransition(() => setCustomEnd(v))}
                ariaLabel="Demo cost date window"
              />
            }
            fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
            bump={() => startTransition(() => setFetchKey((k) => k + 1))}
          />
        </Suspense>
      </div>
    </div>
  );
};

export default DemoCostsPage;
