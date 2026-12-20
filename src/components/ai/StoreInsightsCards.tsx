import React, { Suspense, useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Calendar, MoreHorizontal } from "lucide-react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { TenantStoreInsightsQuery } from "@/api/queries/TenantStoreInsightsQuery";
import { PilotMutationsCreateStoreActionMutation } from "@/api/mutations/PilotMutationsCreateStoreActionMutation";
import type { TenantStoreInsightsQuery as QueryType } from "@api/queries/__generated__/TenantStoreInsightsQuery.graphql";
import type { PilotMutationsCreateStoreActionMutation as CreateActionMutationType } from "@/api/mutations/__generated__/PilotMutationsCreateStoreActionMutation.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { groupRecommendations, insightLabel, visibleInsights } from "@/lib/storeInsights";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { storeActionLabel, type StoreActionTypeKind } from "@/pilot/pilotHelpers";
import { parseLocaleNumber } from "@/utils";

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;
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
const SECONDARY_BTN_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-surface)",
  color: "var(--spark-text)",
} as const;

type Insights = NonNullable<QueryType["response"]["tenantStoreInsights"]>;
type Item = Insights["recommendations"][number];
type AlertItem = Insights["alerts"][number];

const DraftNote: React.FC = () => (
  <p className="text-xs mt-4" style={META}>
    Includes drafts. The brand sees a finding only once it is published.{" "}
    <Link to="/weekly-summaries?view=insights" className="underline underline-offset-2">
      Review them
    </Link>
  </p>
);

const WEEKLY_CATEGORY_CODES = new Set([
  "msrp_price_drift",
  "market_stock_runway",
  "store_fatigue_rebook",
  "sku_retailer_mismatch",
  "rebate_budget_cap",
]);

const NON_STORE_SCOPE_PREFIXES = ["market:", "sku:", "rebate:", "cadence:"];

function isNonStoreInsight(scopeKey: string | null | undefined): boolean {
  const s = (scopeKey ?? "").trim().toLowerCase();
  return NON_STORE_SCOPE_PREFIXES.some((p) => s.startsWith(p));
}

const InsightCategoryBadge: React.FC<{ code: string }> = ({ code }) => {
  if (!WEEKLY_CATEGORY_CODES.has(code)) return null;
  const isWarning =
    code === "msrp_price_drift" ||
    code === "market_stock_runway" ||
    code === "rebate_budget_cap";
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold mr-1.5 mb-1"
      style={
        isWarning
          ? {
              background: "rgba(239, 90, 42, 0.12)",
              color: "var(--spark-flag-ink, #a8340f)",
              border: "1px solid rgba(239, 90, 42, 0.28)",
            }
          : {
              background: "var(--spark-surface-2)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }
      }
    >
      {insightLabel(code)}
    </span>
  );
};

const SubjectStoreChip: React.FC<{
  subject: string | null | undefined;
  kind: string | null | undefined;
  scopeKey?: string | null;
}> = ({ subject, kind, scopeKey }) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const trimmed = (subject ?? "").trim();
  const isStoreSubject =
    Boolean(trimmed) &&
    !isNonStoreInsight(scopeKey) &&
    (kind === "store" || !kind || kind === "venue");
  if (!isStoreSubject) return null;
  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() =>
          openStoreSheet({
            storeName: trimmed,
            fallbackTitle: trimmed,
          })
        }
        className="chip chip-muted chip-sm cursor-pointer hover:underline inline-flex items-center gap-1"
        title={`Open store profile for ${trimmed}`}
      >
        {trimmed}
        <ArrowUpRight size={12} strokeWidth={1.75} />
      </button>
    </div>
  );
};

const RecommendationActionDrawer: React.FC<{
  item: Item;
  initialAction: StoreActionTypeKind;
  onClose: () => void;
  onSaved: () => void;
}> = ({ item, initialAction, onClose, onSaved }) => {
  const [actionType, setActionType] =
    useState<StoreActionTypeKind>(initialAction);
  const [selectedStoreKey, setSelectedStoreKey] = useState(
    item.eligibleStores?.[0]?.storeKey ?? "",
  );
  const [targetDate, setTargetDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [nextReviewDate, setNextReviewDate] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [idempotencyKey] = useState(
    () => `${item.id}:${initialAction}:${Date.now()}`,
  );

  const [commitCreate, inFlight] = useMutation<CreateActionMutationType>(
    PilotMutationsCreateStoreActionMutation,
  );

  const needsStoreChoice = (item.eligibleStores?.length ?? 0) > 1;
  const chosenStoreLabel =
    (item.eligibleStores ?? []).find((st) => st.storeKey === selectedStoreKey)
      ?.storeLabel || item.subject;
  const parsedBudget = parseLocaleNumber(budgetAmount);
  const rebookRequestHref = (() => {
    const params = new URLSearchParams();
    if (chosenStoreLabel?.trim()) params.set("venue", chosenStoreLabel.trim());
    if (targetDate) params.set("date", targetDate);
    const noteParts = [
      notes.trim() || item.text.trim(),
      targetDate ? `Target date: ${targetDate}` : "",
      budgetAmount.trim()
        ? `Approved budget: $${parsedBudget !== null ? parsedBudget : budgetAmount.trim()}`
        : "",
    ].filter(Boolean);
    if (noteParts.length > 0) {
      params.set("notes", noteParts.join(" · ").slice(0, 600));
    }
    return `/requests/create?${params.toString()}`;
  })();

  return (
    <form
      className="mt-3 p-4 rounded-xl space-y-3 text-xs"
      style={{
        ...BORDER,
        background: "var(--spark-surface-2)",
      }}
      onSubmit={(e) => {
        e.preventDefault();
        setErrorMsg(null);
        const budgetTrimmed = budgetAmount.trim();
        const normalizedBudget = budgetTrimmed ? parseLocaleNumber(budgetTrimmed) : null;
        if (budgetTrimmed && (normalizedBudget === null || normalizedBudget < 0)) {
          setErrorMsg("Enter a valid demo budget amount.");
          return;
        }
        commitCreate({
          variables: {
            findingId: String(item.id),
            actionType,
            selectedStoreKey: selectedStoreKey || null,
            idempotencyKey,
            providerUuid: null,
            ownerUserId: null,
            targetDate: targetDate || null,
            dueDate: dueDate || null,
            budgetAmount:
              normalizedBudget !== null ? normalizedBudget.toFixed(2) : null,
            holdReason: holdReason.trim(),
            nextReviewDate: nextReviewDate || null,
            notes: notes.trim(),
          },
          onCompleted: (r) => {
            if (r.createStoreInsightAction.ok) {
              onSaved();
            } else {
              setErrorMsg(
                r.createStoreInsightAction.error ?? "Unable to record action.",
              );
            }
          },
          onError: (err) => {
            setErrorMsg(err.message);
          },
        });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-full p-0.5"
          style={{
            ...BORDER,
            background: "var(--spark-surface)",
          }}
        >
          {(["rebook", "hold", "restock"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActionType(t)}
              className="px-3 py-1 rounded-full font-semibold transition"
              style={actionType === t ? PRIMARY_BTN_STYLE : META}
            >
              {storeActionLabel(t)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2 py-1 rounded-lg font-medium"
          style={META}
        >
          Cancel
        </button>
      </div>

      {errorMsg && (
        <div
          className="p-2.5 rounded-xl font-medium"
          style={{
            background: "rgba(239,90,42,0.12)",
            color: "var(--spark-flag-ink, #ef5a2a)",
            border: "1px solid rgba(239,90,42,0.28)",
          }}
        >
          {errorMsg}
        </div>
      )}

      {needsStoreChoice && (
        <label className="block space-y-1">
          <span style={META}>
            Chain-level finding — choose target store in your workspace *
          </span>
          <select
            required
            value={selectedStoreKey}
            onChange={(e) => setSelectedStoreKey(e.target.value)}
            className="w-full px-3 py-2 rounded-xl"
            style={FIELD_STYLE}
          >
            <option value="">Select eligible store…</option>
            {(item.eligibleStores ?? []).map((st) => (
              <option key={st.storeKey} value={st.storeKey}>
                {st.storeLabel}
              </option>
            ))}
          </select>
        </label>
      )}

      {actionType === "rebook" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span style={META}>Target Return Date</span>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl"
              style={FIELD_STYLE}
            />
          </label>
          <label className="space-y-1">
            <span style={META}>Approved Demo Budget ($)</span>
            <input
              type="text"
              inputMode="decimal"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              placeholder="250.00"
              className="w-full px-3 py-2 rounded-xl mono"
              style={FIELD_STYLE}
            />
          </label>
        </div>
      )}

      {actionType === "hold" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span style={META}>Hold Reason *</span>
            <input
              required
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              placeholder="Out of stock / low velocity"
              className="w-full px-3 py-2 rounded-xl"
              style={FIELD_STYLE}
            />
          </label>
          <label className="space-y-1">
            <span style={META}>Next Review Date</span>
            <input
              type="date"
              value={nextReviewDate}
              onChange={(e) => setNextReviewDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl"
              style={FIELD_STYLE}
            />
          </label>
        </div>
      )}

      {actionType === "restock" && (
        <label className="block space-y-1">
          <span style={META}>Follow-Up / Store Check Due Date</span>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl"
            style={FIELD_STYLE}
          />
        </label>
      )}

      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Instructions or buyer context…"
        className="w-full px-3 py-2 rounded-xl"
        style={FIELD_STYLE}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={inFlight}
          className="px-4 py-2 rounded-xl font-bold transition active:scale-[0.99]"
          style={PRIMARY_BTN_STYLE}
        >
          {inFlight ? "Saving decision…" : `Confirm ${storeActionLabel(actionType)}`}
        </button>
        {actionType === "rebook" ? (
          <Link
            to={rebookRequestHref}
            data-testid="rebook-schedule-request-link"
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl font-semibold transition hover:opacity-85 no-underline"
            style={SECONDARY_BTN_STYLE}
          >
            Schedule demo request →
          </Link>
        ) : null}
      </div>
    </form>
  );
};

const RecommendationRow: React.FC<{
  item: Item;
  first: boolean;
  onActionSaved?: () => void;
}> = ({ item, first, onActionSaved }) => {
  const [openAction, setOpenAction] = useState<StoreActionTypeKind | null>(
    null,
  );

  return (
    <li
      className="py-3.5 first:pt-0 last:pb-0"
      style={first ? undefined : { borderTop: "1px solid var(--spark-border)" }}
    >
      <div className="flex flex-wrap items-center gap-1">
        <InsightCategoryBadge code={item.code} />
        <SubjectStoreChip
          subject={item.subject}
          kind={item.kind}
          scopeKey={item.scopeKey}
        />
      </div>
      <p className="text-sm leading-relaxed" style={TEXT}>
        {item.text}
      </p>

      {/* Additive deterministic evidence strip */}
      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs" style={META}>
        {item.visitCount != null && (
          <span className="mono">{item.visitCount} visits</span>
        )}
        {item.comparisonPeriod && <span>· {item.comparisonPeriod}</span>}
        {item.supportedCost && Number(item.supportedCost) > 0 ? (
          <span className="mono">· Supported cost ${item.supportedCost}</span>
        ) : null}
        {item.adjustedPosUnits != null && (
          <span className="mono">· Adjusted POS {item.adjustedPosUnits}u</span>
        )}
        {item.isDraft && <span>· Draft (actions disabled until published)</span>}
      </div>

      {/* Published-only closed-loop actions (never rendered on drafts or non-store program insights) */}
      {!item.isDraft && !isNonStoreInsight(item.scopeKey) && (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          {item.currentActionType ? (
            <Link
              to="/buyer-report"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              {storeActionLabel(item.currentActionType as StoreActionTypeKind)} ·{" "}
              {item.currentActionStatus}
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setOpenAction("rebook")}
                className="px-3 py-1 rounded-lg text-xs font-semibold transition active:scale-[0.98]"
                style={PRIMARY_BTN_STYLE}
              >
                Rebook
              </button>
              <Link
                to={`/requests/create?venue=${encodeURIComponent(item.subject)}`}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold transition hover:opacity-80"
                style={{
                  ...SECONDARY_BTN_STYLE,
                  textDecoration: "none",
                }}
              >
                Schedule demo →
              </Link>
              <details className="relative">
                <summary
                  className="spark-btn-ghost !py-1.5 !px-2 list-none cursor-pointer inline-flex items-center justify-center [&::-webkit-details-marker]:hidden"
                  aria-label="More store actions"
                >
                  <MoreHorizontal size={14} strokeWidth={1.9} aria-hidden="true" />
                </summary>
                <div
                  className="spark-popover absolute right-0 mt-1.5 z-30 min-w-[176px] rounded-xl p-1 flex flex-col gap-0.5"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2)",
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.closest("details")?.removeAttribute("open");
                      setOpenAction("hold");
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)]"
                    style={TEXT}
                  >
                    Hold
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.closest("details")?.removeAttribute("open");
                      setOpenAction("restock");
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)]"
                    style={TEXT}
                  >
                    Restock check
                  </button>
                  {extractRetailerBannerName(item.subject) ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.closest("details")?.removeAttribute("open");
                        useBuyerPackStore.getState().openBuyerPack({
                          retailer: extractRetailerBannerName(item.subject),
                          startDate: item.periodStart ?? undefined,
                          endDate: item.periodEnd ?? undefined,
                          autoGenerate: true,
                        });
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)]"
                      style={TEXT}
                      title={`Build a 1-click Buyer Pitch Pack for ${extractRetailerBannerName(item.subject)}`}
                    >
                      Build Buyer Pack
                    </button>
                  ) : null}
                </div>
              </details>
            </>
          )}
        </div>
      )}

      {openAction && !item.isDraft && (
        <RecommendationActionDrawer
          item={item}
          initialAction={openAction}
          onClose={() => setOpenAction(null)}
          onSaved={() => {
            setOpenAction(null);
            onActionSaved?.();
          }}
        />
      )}
    </li>
  );
};

const AlertItemRow: React.FC<{ item: AlertItem; first: boolean }> = ({
  item,
  first,
}) => (
  <li
    className="py-3 first:pt-0 last:pb-0"
    style={first ? undefined : { borderTop: "1px solid var(--spark-border)" }}
  >
    <div className="flex flex-wrap items-center gap-1">
      <InsightCategoryBadge code={item.code} />
      <SubjectStoreChip
        subject={item.subject}
        kind={item.kind}
        scopeKey={item.scopeKey}
      />
    </div>
    <p className="text-sm leading-relaxed" style={TEXT}>
      {item.text}
    </p>
    {item.isDraft ? (
      <p className="text-xs mt-1" style={META}>
        Draft
      </p>
    ) : null}
  </li>
);

const Group: React.FC<{
  title: string;
  items: readonly Item[];
  onActionSaved?: () => void;
}> = ({ title, items, onActionSaved }) =>
  items.length ? (
    <div>
      <h3 className="text-xs font-semibold mb-2" style={META}>
        {title}
      </h3>
      <ul className="m-0 p-0 list-none">
        {items.map((item, i) => (
          <RecommendationRow
            key={item.id}
            item={item}
            first={i === 0}
            onActionSaved={onActionSaved}
          />
        ))}
      </ul>
    </div>
  ) : null;

/** "Where to go next": stores to go back to, and what to fix. */
export const WhereToGoNextCard: React.FC<{
  items: readonly Item[];
  onActionSaved?: () => void;
}> = ({ items, onActionSaved }) => {
  if (!items.length) return null;
  const { goBack, fix } = groupRecommendations(items);

  const goBackWaveDoors: Array<{ storeKey: string; storeLabel: string }> = [];
  const seenWaveKeys = new Set<string>();
  for (const item of goBack) {
    if (item.isDraft) continue;
    const eligible = item.eligibleStores ?? [];
    if (eligible.length > 0) {
      for (const st of eligible) {
        const key = (st.storeKey ?? "").trim();
        if (!key || seenWaveKeys.has(key)) continue;
        seenWaveKeys.add(key);
        goBackWaveDoors.push({
          storeKey: key,
          storeLabel: (st.storeLabel || item.subject || "").trim(),
        });
      }
    } else {
      const scope = (item.scopeKey ?? "").trim();
      if (/^[se]\d{1,18}$/.test(scope) && !seenWaveKeys.has(scope)) {
        seenWaveKeys.add(scope);
        goBackWaveDoors.push({
          storeKey: scope,
          storeLabel: (item.subject || "").trim(),
        });
      }
    }
  }

  const bookWaveHref =
    goBackWaveDoors.length > 0
      ? (() => {
          const params = new URLSearchParams();
          params.set("wave", "1");
          params.set(
            "waveStores",
            goBackWaveDoors.map((d) => d.storeKey).join(","),
          );
          const names = goBackWaveDoors
            .map((d) => d.storeLabel)
            .filter(Boolean);
          if (names.length > 0) {
            params.set("waveNames", names.join("|"));
          }
          return `/account-map?${params.toString()}`;
        })()
      : null;

  return (
    <section className="spark-card spark-data-card rounded-xl">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-x-4 gap-y-2">
        <h2
          className="display text-lg lg:text-xl font-bold"
          style={{ letterSpacing: "-0.02em" }}
        >
          Where to go next
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-xs" style={META}>
          {bookWaveHref ? (
            <Link
              to={bookWaveHref}
              data-testid="where-next-book-wave-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold no-underline transition hover:opacity-90"
              style={PRIMARY_BTN_STYLE}
            >
              <Calendar size={12.5} strokeWidth={1.9} aria-hidden="true" />
              <span>
                Book all &ldquo;Go back&rdquo; doors as Wave ({goBackWaveDoors.length})
              </span>
            </Link>
          ) : null}
          <span>Last 90 days</span>
          <Link to="/buyer-report" className="underline underline-offset-2">
            Weekly buyer table →
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-5 max-w-3xl">
        <Group title="Go back" items={goBack} onActionSaved={onActionSaved} />
        <Group title="Fix" items={fix} onActionSaved={onActionSaved} />
      </div>
      {items.some((i) => i.isDraft) ? (
        <DraftNote />
      ) : (
        <p className="text-xs mt-4" style={META}>
          Worked out from approved recaps. Visits with no product are left out of conversion.
          Reviewed by the Ignite team.
        </p>
      )}
    </section>
  );
};

/** Short factual notices about the last finished week. */
export const AlertsCard: React.FC<{ items: readonly AlertItem[] }> = ({
  items,
}) => {
  if (!items.length) return null;
  if (items.length <= 2) {
    return (
      <section
        aria-label="Program alerts"
        className="rounded-lg border px-3.5 py-2.5 space-y-2"
        style={{
          background: "var(--spark-surface)",
          borderColor: "var(--spark-border)",
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2
            className="text-xs font-semibold uppercase tracking-wide m-0"
            style={META}
          >
            Alerts
          </h2>
          <span className="text-xs" style={META}>
            From approved recaps
          </span>
        </div>
        <ul className="m-0 p-0 list-none space-y-1.5">
          {items.map((item, i) => (
            <li
              key={item.id}
              className={i > 0 ? "pt-1.5 border-t" : undefined}
              style={i > 0 ? { borderColor: "var(--spark-hairline, var(--spark-border))" } : undefined}
            >
              <div className="flex flex-wrap items-center gap-1">
                <InsightCategoryBadge code={item.code} />
                <SubjectStoreChip
                  subject={item.subject}
                  kind={item.kind}
                  scopeKey={item.scopeKey}
                />
              </div>
              <p className="text-xs sm:text-sm leading-snug m-0" style={TEXT}>
                {item.text}
              </p>
              {item.isDraft ? (
                <p className="text-xs mt-0.5 mb-0" style={META}>
                  Draft
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        {items.some((i) => i.isDraft) ? <DraftNote /> : null}
      </section>
    );
  }
  return (
    <section className="spark-card spark-data-card rounded-xl">
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-x-4 gap-y-1">
        <h2
          className="display text-lg lg:text-xl font-bold"
          style={{ letterSpacing: "-0.02em" }}
        >
          Alerts
        </h2>
        <p className="text-xs" style={META}>
          From approved recaps
        </p>
      </div>
      <ul className="m-0 p-0 list-none max-w-3xl">
        {items.map((item, i) => (
          <AlertItemRow key={item.id} item={item} first={i === 0} />
        ))}
      </ul>
      {items.some((i) => i.isDraft) ? (
        <DraftNote />
      ) : (
        <p className="text-xs mt-4" style={META}>
          Reviewed by the Ignite team.
        </p>
      )}
    </section>
  );
};

const Body: React.FC<{ tenantId: string; forClient: boolean }> = ({
  tenantId,
  forClient,
}) => {
  const [fetchKey, setFetchKey] = useState(0);
  const data = useLazyLoadQuery<QueryType>(
    TenantStoreInsightsQuery,
    { tenantId },
    { fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network", fetchKey },
  );
  const insights = data.tenantStoreInsights;
  if (!insights) return null;
  // Never a draft in the brand's view, whatever the server sent.
  const recommendations = visibleInsights(insights.recommendations, forClient);
  const alerts = visibleInsights(insights.alerts, forClient);
  if (!recommendations.length && !alerts.length) return null;
  return (
    <div className="flex flex-col gap-4">
      <AlertsCard items={alerts} />
      <WhereToGoNextCard
        items={recommendations}
        onActionSaved={() => setFetchKey((k) => k + 1)}
      />
    </div>
  );
};

/**
 * The brand dashboard's "Alerts" and "Where to go next" cards. The query
 * stays off the page document, so if it fails the boundary renders nothing
 * and the rest of the dashboard still loads. Nothing here asks the model.
 */
const StoreInsightsCards: React.FC<{ tenantId: string; forClient?: boolean }> = ({
  tenantId,
  forClient = false,
}) => {
  if (!tenantId) return null;
  return (
    <ErrorBoundary key={tenantId} fallback={null}>
      <Suspense fallback={null}>
        <Body tenantId={tenantId} forClient={forClient} />
      </Suspense>
    </ErrorBoundary>
  );
};

export default StoreInsightsCards;
