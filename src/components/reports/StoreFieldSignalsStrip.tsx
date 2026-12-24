import React, { useState } from "react";
import { useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  Check,
  Copy,
  PackageCheck,
  PauseCircle,
  Tag,
  UserCheck,
} from "lucide-react";
import { PilotMutationsCreateStoreActionMutation } from "@/api/mutations/PilotMutationsCreateStoreActionMutation";
import type { PilotMutationsCreateStoreActionMutation as CreateStoreActionMutationType } from "@/api/mutations/__generated__/PilotMutationsCreateStoreActionMutation.graphql";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { formatDistributorRestockBrief } from "@/lib/storeProfile";
import { useAlertStore } from "@/store/alertStore";
import { CanEdit } from "@/shared/ViewOnly";

export interface StoreFieldSignalsData {
  hasSignals?: boolean;
  managerContact?: string | null;
  managerNote?: string | null;
  managerDate?: string | null;
  reorderDetail?: string | null;
  reorderDate?: string | null;
  competitorBrand?: string | null;
  competitorDetail?: string | null;
  competitorDate?: string | null;
  stockoutDetail?: string | null;
  stockoutDate?: string | null;
}

const FIND_STORE_INSIGHT_QUERY = `
  query StoreSignalLookupFinding($tenantId: ID!) {
    tenantStoreInsights(tenantId: $tenantId) {
      recommendations {
        id
        scopeKey
        subject
        isDraft
        eligibleStores {
          storeKey
        }
      }
      alerts {
        id
        scopeKey
        subject
        isDraft
      }
    }
  }
`;

function isoDateOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

interface SignalActionControlsProps {
  tenantId: string;
  storeKey: string;
  storeName?: string | null;
  findingId?: string | null;
  cardKey: "stockout" | "reorder";
  detail: string;
  restockBriefText: string;
  lightTheme: boolean;
  border: string;
}

const StoreSignalActionControls: React.FC<SignalActionControlsProps> = ({
  tenantId,
  storeKey,
  storeName,
  findingId,
  cardKey,
  detail,
  restockBriefText,
  lightTheme,
  border,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitAction, inFlight] = useMutation<CreateStoreActionMutationType>(
    PilotMutationsCreateStoreActionMutation,
  );
  const [resolvingAction, setResolvingAction] = useState<"restock" | "hold" | null>(
    null,
  );
  const [recordedAction, setRecordedAction] = useState<"restock" | "hold" | null>(
    null,
  );

  const runSignalAction = async (actionType: "restock" | "hold") => {
    if (inFlight || resolvingAction) return;
    setResolvingAction(actionType);
    try {
      let resolvedFindingId = (findingId ?? "").trim();
      if (!resolvedFindingId) {
        const lookup = await executeAuthenticatedGraphQL<{
          tenantStoreInsights?: {
            recommendations?: Array<{
              id: string;
              scopeKey?: string | null;
              subject?: string | null;
              isDraft?: boolean;
              eligibleStores?: Array<{ storeKey: string }> | null;
            }> | null;
            alerts?: Array<{
              id: string;
              scopeKey?: string | null;
              subject?: string | null;
              isDraft?: boolean;
            }> | null;
          } | null;
        }>(FIND_STORE_INSIGHT_QUERY, { tenantId }, { operationKind: "query" });

        const normName = (storeName ?? "").trim().toLowerCase();
        const recs = (lookup.data?.tenantStoreInsights?.recommendations ?? []).filter(
          (r) => !r.isDraft,
        );
        const recMatch =
          recs.find(
            (r) =>
              r.scopeKey === storeKey ||
              (r.eligibleStores ?? []).some((s) => s.storeKey === storeKey),
          ) ||
          (normName
            ? recs.find((r) => (r.subject ?? "").trim().toLowerCase() === normName)
            : undefined);

        if (recMatch?.id) {
          resolvedFindingId = recMatch.id;
        } else {
          const alerts = (lookup.data?.tenantStoreInsights?.alerts ?? []).filter(
            (a) => !a.isDraft,
          );
          const alertMatch =
            alerts.find((a) => a.scopeKey === storeKey) ||
            (normName
              ? alerts.find((a) => (a.subject ?? "").trim().toLowerCase() === normName)
              : undefined);
          if (alertMatch?.id) resolvedFindingId = alertMatch.id;
        }
      }

      if (!resolvedFindingId) {
        if (actionType === "restock" && typeof navigator !== "undefined" && navigator.clipboard) {
          await navigator.clipboard.writeText(restockBriefText).catch(() => {});
          showAlert(
            "No published insight finding exists for this door yet — restock brief copied for immediate follow-up.",
            "info",
          );
        } else {
          showAlert(
            "No published insight finding exists for this door yet — publish a store insight or note the hold in store logistics.",
            "info",
          );
        }
        setResolvingAction(null);
        return;
      }

      const todayIso = isoDateOffset(0);
      const dueDate = actionType === "restock" ? isoDateOffset(7) : null;
      const nextReviewDate = actionType === "hold" ? isoDateOffset(14) : null;
      const holdReason =
        actionType === "hold"
          ? detail.trim().slice(0, 200) || "Low stock / OOS flagged on store profile"
          : "";

      commitAction({
        variables: {
          findingId: resolvedFindingId,
          actionType,
          selectedStoreKey: storeKey,
          idempotencyKey: `signal:${storeKey}:${actionType}:${todayIso}`,
          providerUuid: null,
          ownerUserId: null,
          targetDate: null,
          dueDate,
          budgetAmount: null,
          holdReason,
          nextReviewDate,
          notes: detail.trim().slice(0, 400),
        },
        onCompleted: (resp) => {
          setResolvingAction(null);
          if (resp.createStoreInsightAction?.ok) {
            setRecordedAction(actionType);
            showAlert(
              actionType === "restock"
                ? "Restock check flagged in weekly buyer actions."
                : "Rebooking hold recorded with 14-day review date.",
              "success",
            );
          } else {
            showAlert(
              resp.createStoreInsightAction?.error ||
                "Could not record store action.",
              "warning",
            );
          }
        },
        onError: (err) => {
          setResolvingAction(null);
          showAlert(err.message || "Could not record store action.", "warning");
        },
      });
    } catch {
      setResolvingAction(null);
      showAlert("Could not record store action right now.", "warning");
    }
  };

  const btnStyle = {
    background: lightTheme ? "#f2f4f4" : "var(--spark-surface-2)",
    color: lightTheme ? "#171a1c" : "var(--spark-text)",
    border: `1px solid ${border}`,
  };

  const okBadgeStyle = {
    background: lightTheme ? "#e8f2ec" : "var(--spark-ok-bg)",
    color: lightTheme ? "#17683e" : "var(--spark-ok-ink)",
    border: `1px solid ${lightTheme ? "rgba(23, 104, 62,0.24)" : "var(--spark-ok-border)"}`,
  };

  if (recordedAction) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold"
        style={okBadgeStyle}
      >
        <Check size={11.5} strokeWidth={2.2} />
        <span>
          {recordedAction === "restock" ? "Restock check flagged" : "Rebooking held"}
        </span>
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        data-testid="signal-action-restock-btn"
        disabled={inFlight || resolvingAction !== null}
        onClick={() => void runSignalAction("restock")}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer hover:opacity-85 disabled:opacity-50"
        style={btnStyle}
      >
        <PackageCheck size={11.5} strokeWidth={1.9} />
        <span>
          {resolvingAction === "restock" ? "Flagging…" : "Flag Restock Check"}
        </span>
      </button>
      {cardKey === "stockout" ? (
        <button
          type="button"
          data-testid="signal-action-hold-btn"
          disabled={inFlight || resolvingAction !== null}
          onClick={() => void runSignalAction("hold")}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer hover:opacity-85 disabled:opacity-50"
          style={btnStyle}
        >
          <PauseCircle size={11.5} strokeWidth={1.9} />
          <span>
            {resolvingAction === "hold" ? "Holding…" : "Hold Rebooking"}
          </span>
        </button>
      ) : null}
    </>
  );
};

export const StoreFieldSignalsStrip: React.FC<{
  signals: StoreFieldSignalsData | null | undefined;
  lightTheme?: boolean;
  tenantId?: string | null;
  storeKey?: string | null;
  storeName?: string | null;
  storeAddress?: string | null;
  distributorName?: string | null;
  latestShelfPhotoUrl?: string | null;
  findingId?: string | null;
}> = ({
  signals,
  lightTheme = false,
  tenantId,
  storeKey,
  storeName,
  storeAddress,
  distributorName,
  latestShelfPhotoUrl,
  findingId,
}) => {
  const [copiedCardKey, setCopiedCardKey] = useState<string | null>(null);

  if (!signals) return null;

  const cards: Array<{
    key: "reorder" | "manager" | "stockout" | "competitor";
    badge: string;
    title: string;
    detail: string;
    date: string;
    tone: "ok" | "warn" | "neutral";
    icon: React.ReactNode;
  }> = [];

  if (signals.reorderDetail) {
    cards.push({
      key: "reorder",
      badge: "Reorder Lead",
      title: "Store asked for replenishment",
      detail: signals.reorderDetail,
      date: signals.reorderDate || "",
      tone: "ok",
      icon: <PackageCheck size={13.5} />,
    });
  }
  if (signals.managerContact || signals.managerNote) {
    cards.push({
      key: "manager",
      badge: "Manager / Buyer Contact",
      title: signals.managerContact || "Store decision-maker note",
      detail: signals.managerNote || signals.managerContact || "",
      date: signals.managerDate || "",
      tone: "neutral",
      icon: <UserCheck size={13.5} />,
    });
  }
  if (signals.stockoutDetail) {
    cards.push({
      key: "stockout",
      badge: "Low Stock / OOS",
      title: "Shelf stock alert",
      detail: signals.stockoutDetail,
      date: signals.stockoutDate || "",
      tone: "warn",
      icon: <AlertTriangle size={13.5} />,
    });
  }
  if (signals.competitorDetail) {
    cards.push({
      key: "competitor",
      badge: "Competitor Promo",
      title: signals.competitorBrand
        ? `${signals.competitorBrand} activity`
        : "Competing shelf promo spotted",
      detail: signals.competitorDetail,
      date: signals.competitorDate || "",
      tone: "neutral",
      icon: <Tag size={13.5} />,
    });
  }

  if (cards.length === 0) return null;

  const surface = lightTheme ? "#ffffff" : "var(--spark-surface)";
  const border = lightTheme ? "#e1e5e6" : "var(--spark-border)";
  const ink = lightTheme ? "#171a1c" : "var(--spark-text)";
  const meta = lightTheme ? "#5b6469" : "var(--spark-text-meta)";
  const canRecordAction = Boolean(tenantId && storeKey);

  const handleCopyBrief = async (
    cardKey: string,
    briefText: string,
  ) => {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopiedCardKey(cardKey);
      window.setTimeout(() => {
        setCopiedCardKey((cur) => (cur === cardKey ? null : cur));
      }, 2200);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <section aria-label="Captured field intelligence" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="text-sm font-semibold m-0"
          style={{ color: ink }}
        >
          Field intelligence captured at this door
        </h2>
        <span className="text-xs tab-num" style={{ color: meta }}>
          Extracted from approved field recaps
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {cards.map((card) => {
          const pillStyle =
            card.tone === "ok"
              ? {
                  background: lightTheme ? "#e8f2ec" : "var(--spark-ok-bg)",
                  color: lightTheme ? "#17683e" : "var(--spark-ok-ink)",
                  border: `1px solid ${lightTheme ? "rgba(23, 104, 62,0.24)" : "var(--spark-ok-border)"}`,
                }
              : card.tone === "warn"
                ? {
                    background: "rgba(217, 119, 6, 0.12)",
                    color: lightTheme ? "#92400e" : "#d97706",
                    border: "1px solid rgba(217, 119, 6, 0.28)",
                  }
                : {
                    background: lightTheme ? "#f2f4f4" : "var(--spark-surface-2)",
                    color: ink,
                    border: `1px solid ${border}`,
                  };

          const isActionableRestock =
            card.key === "stockout" || card.key === "reorder";
          const restockBriefText = isActionableRestock
            ? formatDistributorRestockBrief({
                storeName,
                address: storeAddress,
                distributorName,
                managerContact: signals.managerContact,
                managerNote: signals.managerNote,
                signalLabel:
                  card.key === "stockout" ? "Low Stock / OOS" : "Reorder Request",
                signalDetail: card.detail,
                signalDate: card.date,
                latestShelfPhotoUrl,
              })
            : "";

          return (
            <div
              key={card.key}
              className="rounded-xl p-3.5 space-y-1.5 flex flex-col justify-between"
              style={{
                background: surface,
                border: `1px solid ${border}`,
              }}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold"
                    style={pillStyle}
                  >
                    {card.icon}
                    <span>{card.badge}</span>
                  </span>
                  {card.date ? (
                    <span className="text-xs tab-num" style={{ color: meta }}>
                      {card.date}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs font-semibold m-0" style={{ color: ink }}>
                  {card.title}
                </p>
                {card.detail && card.detail !== card.title ? (
                  <p className="text-xs leading-snug m-0" style={{ color: meta }}>
                    {card.detail}
                  </p>
                ) : null}
              </div>

              {isActionableRestock ? (
                <div
                  className="flex flex-wrap items-center gap-1.5 pt-2 mt-1"
                  style={{ borderTop: `1px solid ${border}` }}
                >
                  <button
                    type="button"
                    data-testid="signal-copy-restock-brief-btn"
                    onClick={() => void handleCopyBrief(card.key, restockBriefText)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer hover:opacity-85"
                    style={{
                      background: lightTheme ? "#f2f4f4" : "var(--spark-surface-2)",
                      color: ink,
                      border: `1px solid ${border}`,
                    }}
                    title="Copy store, address, contact, stockout/reorder quote, and shelf photo link"
                  >
                    {copiedCardKey === card.key ? (
                      <Check size={11.5} strokeWidth={2.2} />
                    ) : (
                      <Copy size={11.5} strokeWidth={1.85} />
                    )}
                    <span>
                      {copiedCardKey === card.key
                        ? "Restock brief copied"
                        : "Copy Distributor Restock Brief"}
                    </span>
                  </button>

                  {canRecordAction && tenantId && storeKey ? (
                    <CanEdit>
                    <StoreSignalActionControls
                      tenantId={tenantId}
                      storeKey={storeKey}
                      storeName={storeName}
                      findingId={findingId}
                      cardKey={card.key as "stockout" | "reorder"}
                      detail={card.detail}
                      restockBriefText={restockBriefText}
                      lightTheme={lightTheme}
                      border={border}
                    />
                    </CanEdit>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default StoreFieldSignalsStrip;
