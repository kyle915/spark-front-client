import { useEffect, useMemo, useRef, useState } from "react";
import { fetchQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { ArrowRight, CheckCircle2, GitMerge, Search } from "lucide-react";
import { RetailersQuery } from "@/api/queries/RetailersQuery";
import type { RetailersQuery as RetailersQueryType } from "@/api/queries/__generated__/RetailersQuery.graphql";
import { MergeRetailersMutation } from "@/api/mutations/MergeRetailersMutation";
import type { MergeRetailersMutation as MergeRetailersMutationType } from "@/api/mutations/__generated__/MergeRetailersMutation.graphql";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAlertStore } from "@/store/alertStore";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { SparkConfirm } from "@/shared/SparkConfirm";

interface RetailerOption {
  id: string;
  uuid: string;
  name: string;
  address: string;
  stateLabel: string;
}

interface MergeResultSummary {
  sourceName: string;
  targetName: string;
  movedEvents: number;
  movedRequests: number;
  movedRecaps: number;
  message: string;
}

function useRetailerPickerList(
  open: boolean,
  tenantId: string | null,
  search: string,
  reloadNonce: number,
) {
  const environment = useRelayEnvironment();
  const debounced = useDebouncedValue(search.trim(), 250);
  const [items, setItems] = useState<RetailerOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !tenantId) return;
    let active = true;
    setLoading(true);
    fetchQuery<RetailersQueryType>(
      environment,
      RetailersQuery,
      {
        filters: { tenantId },
        q: debounced || undefined,
        first: 60,
      },
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .then((res) => {
        if (!active) return;
        const rows: RetailerOption[] = (res?.retailers?.edges ?? []).flatMap(
          (edge) => {
            const node = edge?.node;
            if (!node) return [];
            const st = node.location?.state;
            return [
              {
                id: node.id,
                uuid: node.uuid,
                name: node.name,
                address: node.address ?? "",
                stateLabel: st?.code || st?.name || "",
              },
            ];
          },
        );
        setItems(rows);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, tenantId, debounced, environment, reloadNonce]);

  return { items, loading };
}

export function MergeRetailersSheet({
  open,
  onOpenChange,
  tenantId,
  onMerged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string | null;
  onMerged?: () => void;
}) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitMerge, isMerging] =
    useMutation<MergeRetailersMutationType>(MergeRetailersMutation);

  const [sourceQuery, setSourceQuery] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [sourceRetailer, setSourceRetailer] = useState<RetailerOption | null>(
    null,
  );
  const [targetRetailer, setTargetRetailer] = useState<RetailerOption | null>(
    null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastResult, setLastResult] = useState<MergeResultSummary | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setSourceQuery("");
    setTargetQuery("");
    setSourceRetailer(null);
    setTargetRetailer(null);
    setConfirmOpen(false);
    setLastResult(null);
  }, [open]);

  const sourceList = useRetailerPickerList(
    open,
    tenantId,
    sourceQuery,
    reloadNonce,
  );
  const targetList = useRetailerPickerList(
    open,
    tenantId,
    targetQuery,
    reloadNonce,
  );

  const filteredTargetItems = useMemo(
    () =>
      sourceRetailer
        ? targetList.items.filter((r) => r.id !== sourceRetailer.id)
        : targetList.items,
    [sourceRetailer, targetList.items],
  );

  const canMerge =
    Boolean(sourceRetailer) &&
    Boolean(targetRetailer) &&
    sourceRetailer?.id !== targetRetailer?.id &&
    !isMerging;

  const executeMerge = () => {
    if (!sourceRetailer || !targetRetailer) return;
    const src = sourceRetailer;
    const tgt = targetRetailer;
    commitMerge({
      variables: {
        sourceRetailerId: src.id,
        targetRetailerId: tgt.id,
      },
      onCompleted: (res, errors) => {
        setConfirmOpen(false);
        const payload = res?.mergeRetailers;
        if (errors?.length || !payload?.ok) {
          showAlert(
            payload?.message ||
              errors?.[0]?.message ||
              "Could not merge retailers.",
            "error",
          );
          return;
        }
        const summary: MergeResultSummary = {
          sourceName: src.name,
          targetName: tgt.name,
          movedEvents: payload.movedEvents ?? 0,
          movedRequests: payload.movedRequests ?? 0,
          movedRecaps: payload.movedRecaps ?? 0,
          message: payload.message || "Retailers merged.",
        };
        setLastResult(summary);
        setSourceRetailer(null);
        setReloadNonce((n) => n + 1);
        showAlert(
          `Merged "${src.name}" into "${tgt.name}" — moved ${summary.movedEvents} events, ${summary.movedRequests} requests, ${summary.movedRecaps} recaps.`,
          "success",
        );
        onMerged?.();
      },
      onError: (err) => {
        setConfirmOpen(false);
        showAlert(err.message || "Could not merge retailers.", "error");
      },
    });
  };

  return (
    <>
      <SparkSheet
        open={open}
        onOpenChange={onOpenChange}
        side="right"
        size="md"
        eyebrow="Catalog Hygiene · Staff Only"
        title="Merge Duplicate Retailers"
        dismissDisabled={isMerging}
      >
        <div className="space-y-5 spark-scale">
          <p
            className="text-xs leading-relaxed m-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Atomically combine two duplicate retailer rows within this brand.
            All events, requests, recaps, and linked records on the{" "}
            <strong>Source</strong> retailer will move to the{" "}
            <strong>Target</strong> canonical retailer, and the Source row will
            be removed.
          </p>

          {lastResult ? (
            <div
              role="status"
              className="rounded-xl p-3.5 space-y-1.5"
              style={{
                background: "var(--spark-ok-bg)",
                border: "1px solid var(--spark-ok-border)",
                color: "var(--spark-ok-ink)",
              }}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" />
                <span>
                  Merged “{lastResult.sourceName}” into “{lastResult.targetName}”
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 mono text-[11px] tab-num">
                <span>{lastResult.movedEvents} events moved</span>
                <span>{lastResult.movedRequests} requests moved</span>
                <span>{lastResult.movedRecaps} recaps moved</span>
              </div>
            </div>
          ) : null}

          {/* Source retailer picker */}
          <div className="space-y-2">
            <label
              htmlFor="merge-source-search"
              className="label-mini block"
            >
              1. Source retailer (duplicate to merge &amp; remove)
            </label>
            <div className="relative">
              <Search
                size={13.5}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--spark-text-meta)" }}
                aria-hidden="true"
              />
              <input
                id="merge-source-search"
                type="text"
                value={sourceQuery}
                onChange={(e) => setSourceQuery(e.target.value)}
                placeholder="Search source retailer name or address…"
                className="spark-input w-full pl-8 pr-3 py-2 text-xs"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              />
            </div>
            {sourceRetailer ? (
              <div
                className="rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                style={{
                  background: "rgba(239, 90, 42, 0.1)",
                  border: "1px solid rgba(239, 90, 42, 0.35)",
                }}
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate m-0">
                    {sourceRetailer.name}
                  </p>
                  {sourceRetailer.address || sourceRetailer.stateLabel ? (
                    <p
                      className="text-[11px] truncate m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {[sourceRetailer.address, sourceRetailer.stateLabel]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setSourceRetailer(null)}
                  className="text-[11px] font-semibold underline cursor-pointer bg-transparent border-0 shrink-0"
                  style={{ color: "var(--spark-orange)" }}
                >
                  Change
                </button>
              </div>
            ) : (
              <div
                className="rounded-xl max-h-44 overflow-y-auto divide-y"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {sourceList.loading ? (
                  <p
                    className="p-3 text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Loading retailers…
                  </p>
                ) : sourceList.items.length === 0 ? (
                  <p
                    className="p-3 text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No retailers match that search.
                  </p>
                ) : (
                  sourceList.items.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSourceRetailer(r);
                        if (targetRetailer?.id === r.id) {
                          setTargetRetailer(null);
                        }
                      }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--spark-surface)] transition cursor-pointer bg-transparent border-0 block"
                      style={{ borderColor: "var(--spark-border)" }}
                    >
                      <span className="font-semibold block truncate">
                        {r.name}
                      </span>
                      {r.address || r.stateLabel ? (
                        <span
                          className="text-[11px] block truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {[r.address, r.stateLabel].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Target canonical retailer picker */}
          <div className="space-y-2">
            <label
              htmlFor="merge-target-search"
              className="label-mini block"
            >
              2. Target canonical retailer (keep)
            </label>
            <div className="relative">
              <Search
                size={13.5}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--spark-text-meta)" }}
                aria-hidden="true"
              />
              <input
                id="merge-target-search"
                type="text"
                value={targetQuery}
                onChange={(e) => setTargetQuery(e.target.value)}
                placeholder="Search canonical target retailer…"
                className="spark-input w-full pl-8 pr-3 py-2 text-xs"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              />
            </div>
            {targetRetailer ? (
              <div
                className="rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                style={{
                  background: "rgba(var(--spark-accent-rgb), 0.1)",
                  border: "1px solid rgba(var(--spark-accent-rgb), 0.38)",
                }}
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate m-0">
                    {targetRetailer.name}
                  </p>
                  {targetRetailer.address || targetRetailer.stateLabel ? (
                    <p
                      className="text-[11px] truncate m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {[targetRetailer.address, targetRetailer.stateLabel]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setTargetRetailer(null)}
                  className="text-[11px] font-semibold underline cursor-pointer bg-transparent border-0 shrink-0"
                  style={{ color: "var(--spark-lime)" }}
                >
                  Change
                </button>
              </div>
            ) : (
              <div
                className="rounded-xl max-h-44 overflow-y-auto divide-y"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {targetList.loading ? (
                  <p
                    className="p-3 text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Loading retailers…
                  </p>
                ) : filteredTargetItems.length === 0 ? (
                  <p
                    className="p-3 text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No canonical target retailers match that search.
                  </p>
                ) : (
                  filteredTargetItems.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setTargetRetailer(r)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--spark-surface)] transition cursor-pointer bg-transparent border-0 block"
                      style={{ borderColor: "var(--spark-border)" }}
                    >
                      <span className="font-semibold block truncate">
                        {r.name}
                      </span>
                      {r.address || r.stateLabel ? (
                        <span
                          className="text-[11px] block truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {[r.address, r.stateLabel].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {sourceRetailer && targetRetailer ? (
            <div
              className="rounded-xl p-3.5 space-y-2 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p
                className="mono text-[10px] uppercase m-0"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                Merge Preview
              </p>
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <span style={{ color: "var(--spark-orange)" }}>
                  {sourceRetailer.name}
                </span>
                <ArrowRight size={13} aria-hidden="true" />
                <span style={{ color: "var(--spark-lime)" }}>
                  {targetRetailer.name}
                </span>
              </div>
              <p
                className="m-0 text-[11.5px]"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Every event, request, and recap linked to “{sourceRetailer.name}”
                will point to “{targetRetailer.name}”. “{sourceRetailer.name}”
                will be permanently deleted.
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <SparkGhostButton onClick={() => onOpenChange(false)}>
              Close
            </SparkGhostButton>
            <SparkPrimaryButton
              disabled={!canMerge}
              onClick={() => setConfirmOpen(true)}
            >
              <GitMerge size={14} strokeWidth={1.85} />
              Merge Duplicate Retailers
            </SparkPrimaryButton>
          </div>
        </div>
      </SparkSheet>

      {confirmOpen && sourceRetailer && targetRetailer ? (
        <SparkConfirm
          kicker="Permanent catalog merge"
          tone="danger"
          title={`Merge “${sourceRetailer.name}” into “${targetRetailer.name}”?`}
          body={
            <p className="m-0">
              All linked events, requests, and recaps will be reassigned to{" "}
              <strong>{targetRetailer.name}</strong> and{" "}
              <strong>{sourceRetailer.name}</strong> will be deleted. This
              cannot be undone.
            </p>
          }
          confirmLabel="Hold to merge retailers"
          busy={isMerging}
          onConfirm={executeMerge}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}
    </>
  );
}

export default MergeRetailersSheet;
