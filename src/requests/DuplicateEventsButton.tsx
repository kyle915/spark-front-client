import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy } from "lucide-react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { DuplicateEventClustersQuery } from "@/api/queries/DuplicateEventClustersQuery";
import type { DuplicateEventClustersQuery as DuplicateEventClustersQueryType } from "@api/queries/__generated__/DuplicateEventClustersQuery.graphql";
import { MergeEventsMutation } from "@/api/mutations/MergeEventsMutation";
import type { MergeEventsMutation as MergeEventsMutationType } from "@api/mutations/__generated__/MergeEventsMutation.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkOverlay from "@/shared/SparkOverlay";

/**
 * Duplicate-event finder & merge — the "five identical Albertsons"
 * cleanup tool. Admin-gated drop-in for the tracker toolbar.
 *
 * Clusters come from the server (same normalized name, dates within a
 * day). Pick the keeper — defaulted to the row with the most recaps,
 * then the biggest roster — and Merge folds the rest into it:
 * rosters de-duped, recaps/attendance/jobs repointed, duplicates (and
 * their orphaned requests) deleted, all in one transaction.
 */

type Entry = {
  id: string;
  uuid: string;
  name: string;
  date: string | null | undefined;
  address: string;
  recapsFiled: number;
  rosterCount: number;
};
type Cluster = { key: string; events: Entry[] };

const Inner: React.FC<{
  tenantId: string;
  onClose: () => void;
  onMergingChange?: (merging: boolean) => void;
}> = ({
  tenantId,
  onClose,
  onMergingChange,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const data = useLazyLoadQuery<DuplicateEventClustersQueryType>(
    DuplicateEventClustersQuery,
    { tenantId },
    { fetchPolicy: "network-only" },
  );

  const initial = useMemo<Cluster[]>(
    () =>
      (data.duplicateEventClusters ?? []).map((c) => ({
        key: c.key,
        events: c.events.map((e) => ({ ...e })),
      })),
    [data],
  );
  const [clusters, setClusters] = useState<Cluster[]>(initial);
  // keeper choice per cluster index; default = most recaps, then roster.
  const [keepers, setKeepers] = useState<Record<number, string>>(() => {
    const k: Record<number, string> = {};
    initial.forEach((c, i) => {
      const best = [...c.events].sort(
        (a, b) =>
          b.recapsFiled - a.recapsFiled || b.rosterCount - a.rosterCount,
      )[0];
      k[i] = best?.id ?? "";
    });
    return k;
  });
  const [mergingIdx, setMergingIdx] = useState<number | null>(null);
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);

  useEffect(() => {
    onMergingChange?.(mergingIdx !== null);
    return () => onMergingChange?.(false);
  }, [mergingIdx, onMergingChange]);

  const [commit] = useMutation<MergeEventsMutationType>(MergeEventsMutation);

  const executeMerge = (idx: number) => {
    const cluster = clusters[idx];
    const keepId = keepers[idx];
    if (!cluster || !keepId) return;
    const mergeIds = cluster.events
      .map((e) => e.id)
      .filter((id) => id !== keepId);
    setConfirmIdx(null);
    setMergingIdx(idx);
    commit({
      variables: {
        input: { tenantId, keepEventId: keepId, mergeEventIds: mergeIds },
      },
      onCompleted: (res) => {
        setMergingIdx(null);
        const r = res.mergeEvents;
        if (!r?.success) {
          showAlert(r?.message ?? "Merge failed.", "error");
          return;
        }
        showAlert(r.message, "success");
        (r.warnings ?? []).forEach((w) => showAlert(w, "warning"));
        setClusters((cs) => cs.filter((_, i) => i !== idx));
      },
      onError: (err) => {
        setMergingIdx(null);
        showAlert(err.message, "error");
      },
    });
  };

  return (
    <div className="p-4 space-y-3 overflow-y-auto" style={{ maxHeight: "62vh" }}>
      {clusters.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--spark-text-secondary)" }}>
          No duplicate clusters found for this brand — the tracker is
          clean.
        </p>
      ) : (
        clusters.map((c, idx) => (
          <div
            key={`${c.key}-${idx}`}
            className="rounded-xl p-3"
            style={{ border: "1px solid rgba(var(--spark-ink-rgb),0.1)" }}
          >
            <div className="flex items-center justify-between mb-2">
              <p
                className="mono text-[10px]"
                style={{
                  letterSpacing: "0.16em",
                  color: "var(--spark-text-meta)",
                  textTransform: "uppercase",
                }}
              >
                {c.events.length} × {c.key}
              </p>
              <button
                type="button"
                disabled={mergingIdx === idx}
                onClick={() => setConfirmIdx(idx)}
                className="text-xs px-3 py-1.5 rounded-lg font-semibold disabled:opacity-50"
                style={{
                  background: "var(--spark-lime, #f2f3ee)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {mergingIdx === idx
                  ? "Merging…"
                  : `Merge ${c.events.length - 1} into keeper`}
              </button>
            </div>
            {c.events.map((e) => (
              <label
                key={e.id}
                className="flex items-center gap-2 px-2 py-1.5 rounded-lg spark-row-hover cursor-pointer"
              >
                <input
                  type="radio"
                  name={`keeper-${idx}`}
                  checked={keepers[idx] === e.id}
                  onChange={() =>
                    setKeepers((k) => ({ ...k, [idx]: e.id }))
                  }
                />
                <span className="text-sm flex-1 min-w-0 truncate">
                  {e.name}
                  <span
                    className="mono text-[10px] ml-2"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {[e.date, e.address].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span
                  className="mono text-[10px] shrink-0 inline-flex items-center gap-1.5"
                  style={{
                    color:
                      e.recapsFiled > 0
                        ? "var(--spark-lime, #f2f3ee)"
                        : "rgba(var(--spark-ink-rgb),0.4)",
                  }}
                >
                  <span>
                    {e.recapsFiled} recap{e.recapsFiled === 1 ? "" : "s"} ·{" "}
                    {e.rosterCount} BA{e.rosterCount === 1 ? "" : "s"}
                  </span>
                  {keepers[idx] === e.id ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold">
                      <ArrowLeft size={11} strokeWidth={2} aria-hidden="true" />
                      keeper
                    </span>
                  ) : null}
                </span>
              </label>
            ))}
          </div>
        ))
      )}
      <div className="flex justify-end pt-1">
        <button
          type="button"
          disabled={mergingIdx !== null}
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-sm disabled:opacity-50"
          style={{
            background: "transparent",
            border: "1px solid rgba(var(--spark-ink-rgb),0.18)",
            color: "var(--spark-text-secondary)",
          }}
        >
          Done
        </button>
      </div>
      {confirmIdx !== null && clusters[confirmIdx] ? (
        <SparkConfirm
          tone="danger"
          kicker="Merge duplicate events"
          title={`Merge ${clusters[confirmIdx].events.length - 1} duplicate(s) of "${clusters[confirmIdx].events[0]?.name ?? "event"}"?`}
          body="Recaps, rosters, attendance, and jobs move to the selected keeper; the duplicates are permanently deleted."
          confirmLabel="Merge into keeper"
          busy={mergingIdx !== null}
          onConfirm={() => executeMerge(confirmIdx)}
          onCancel={() => setConfirmIdx(null)}
        />
      ) : null}
    </div>
  );
};

const DuplicateEventsButton: React.FC = () => {
  const { isAdmin } = useSparkRole();
  const { tenantId } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [isMerging, setIsMerging] = useState(false);

  if (!isAdmin) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (!tenantId) return;
          setOpen(true);
        }}
        className="pill-btn inline-flex items-center gap-1.5"
        title="Find & merge duplicate events"
      >
        <Copy size={13} strokeWidth={1.9} aria-hidden="true" />
        <span>Duplicates</span>
      </button>
      <SparkOverlay
        open={open && Boolean(tenantId)}
        onClose={() => setOpen(false)}
        saving={isMerging}
        size="lg"
        label="Duplicate events"
      >
        <div
          className="p-4 border-b"
          style={{ borderColor: "var(--spark-border, #1f2418)" }}
        >
          <h2 className="text-lg font-semibold">Duplicate events</h2>
          <p
            className="text-xs mt-1"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Same name, same/adjacent dates. Pick the keeper (the one
            with the recaps usually) and merge — everything repoints,
            the copies are deleted.
          </p>
        </div>
        {tenantId ? (
          <Suspense
            fallback={
              <div
                className="p-6 text-sm"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Scanning for duplicates…
              </div>
            }
          >
            <Inner
              tenantId={tenantId}
              onClose={() => setOpen(false)}
              onMergingChange={setIsMerging}
            />
          </Suspense>
        ) : null}
      </SparkOverlay>
    </>
  );
};

export default DuplicateEventsButton;
