import { Suspense, lazy, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useMutation } from "react-relay/hooks";
import { ArchiveCustomRecapMutation } from "@/api/mutations/ArchiveCustomRecapMutation";
import type { ArchiveCustomRecapMutation as ArchiveCustomRecapMutationType } from "@api/mutations/__generated__/ArchiveCustomRecapMutation.graphql";
import { ArchiveRecapMutation } from "@/api/mutations/ArchiveRecapMutation";
import type { ArchiveRecapMutation as ArchiveRecapMutationType } from "@api/mutations/__generated__/ArchiveRecapMutation.graphql";
import { GenerateCampaignReportPdfMutation } from "@/api/mutations/GenerateCampaignReportPdfMutation";
import type { GenerateCampaignReportPdfMutation as GenerateCampaignReportPdfMutationType } from "@api/mutations/__generated__/GenerateCampaignReportPdfMutation.graphql";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import type { ActionPhase } from "@/motion/opsMotion";
import SparkConfirm from "@/shared/SparkConfirm";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { partitionRecapsForBulkArchive } from "./recapBulkArchive";
import {
  buildBulkRecapPdfFilename,
  formatBulkDownloadPdfLabel,
  openOrDownloadRecapPdf,
} from "./recapBulkPdf";
import type { RecapPhotoZipEntry } from "./recapPhotosZip";
import type { Recap } from "./SparkRecapsList";
import { CanEdit } from "@/shared/ViewOnly";

const EmailCampaignReportModal = lazy(() => import("./EmailCampaignReportModal"));
const ShareRecapsBulkModal = lazy(
  () => import("@/recap/components/ShareRecapsBulkModal"),
);

// Backend cap. Mirrored from `GenerateCampaignReportPdfInput` —
// keeps the sticky action bar's button disabled with a friendly
// message instead of letting the user fire a request that the
// resolver will reject.
const CAMPAIGN_REPORT_MAX = 50;

const limeBtn: CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

export default function RecapsBulkActionsBar({
  isClient,
  selectedIds,
  selectedRecaps,
  allVisibleSelected,
  approvePhase,
  isBulkApproving,
  isMarkingShared,
  onClearSelection,
  onToggleSelectAllVisible,
  onApproveSelected,
  onMarkSelectedShared,
  onRefresh,
  onModalOpenChange,
}: {
  isClient: boolean;
  selectedIds: Set<string>;
  selectedRecaps: Recap[];
  allVisibleSelected: boolean;
  approvePhase: ActionPhase;
  isBulkApproving: boolean;
  isMarkingShared: boolean;
  onClearSelection: () => void;
  onToggleSelectAllVisible: () => void;
  onApproveSelected: () => void;
  onMarkSelectedShared: () => void;
  onRefresh: () => void;
  onModalOpenChange: (open: boolean) => void;
}) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [emailReportOpen, setEmailReportOpen] = useState(false);
  const [bulkShareOpen, setBulkShareOpen] = useState(false);
  const [includeInternalPdfNotes, setIncludeInternalPdfNotes] = useState(false);
  const [bulkZipState, setBulkZipState] = useState<{
    phase: "scanning" | "zipping";
    done: number;
    total: number;
  } | null>(null);
  const [isBulkArchiving, setIsBulkArchiving] = useState(false);
  const [confirmArchiveTargets, setConfirmArchiveTargets] = useState<{
    recapIds: string[];
    customRecapIds: string[];
  } | null>(null);

  const [commitReport, isGeneratingReport] =
    useMutation<GenerateCampaignReportPdfMutationType>(
      GenerateCampaignReportPdfMutation,
    );
  const [commitArchiveRecap] =
    useMutation<ArchiveRecapMutationType>(ArchiveRecapMutation);
  const [commitArchiveCustomRecap] =
    useMutation<ArchiveCustomRecapMutationType>(ArchiveCustomRecapMutation);

  const orderedSelectedIds = useMemo(
    () => selectedRecaps.map((r) => r.id),
    [selectedRecaps],
  );
  const selectedShareRecaps = useMemo(
    () =>
      selectedRecaps.map((r) => ({
        id: r.id,
        kind: r.kind,
        name: r.name,
        shareToken: r.shareToken,
      })),
    [selectedRecaps],
  );

  useEffect(() => {
    onModalOpenChange(
      Boolean(emailReportOpen || bulkShareOpen || confirmArchiveTargets),
    );
    return () => onModalOpenChange(false);
  }, [emailReportOpen, bulkShareOpen, confirmArchiveTargets, onModalOpenChange]);

  const downloadSelectedPhotos = async () => {
    if (selectedIds.size === 0 || bulkZipState) return;
    if (selectedIds.size > CAMPAIGN_REPORT_MAX) {
      showAlert(
        `Photo .zip export is limited to ${CAMPAIGN_REPORT_MAX} recaps at a time. Trim your selection.`,
        "warning",
      );
      return;
    }
    const candidates = selectedRecaps.filter(
      (r) => r.fileCount > 0 || Boolean(r.heroImage),
    );
    if (candidates.length === 0) {
      showAlert("None of the selected recaps have photos attached.", "warning");
      return;
    }

    setBulkZipState({ phase: "scanning", done: 0, total: candidates.length });
    try {
      const [{ fetchQuickPeekPhotos }, { buildBulkRecapPhotosZipFilename, downloadRecapPhotosZip }] =
        await Promise.all([
          import("./useQuickPeekPhotos"),
          import("./recapPhotosZip"),
        ]);
      const perRecapEntries: RecapPhotoZipEntry[][] = new Array(
        candidates.length,
      ).fill([]);
      let cursor = 0;
      let scanned = 0;
      const scanWorker = async () => {
        while (cursor < candidates.length) {
          const idx = cursor;
          cursor += 1;
          const r = candidates[idx]!;
          try {
            const photos = await fetchQuickPeekPhotos({
              uuid: r.uuid,
              kind: r.kind,
              name: r.name,
              heroImage: r.heroImage,
              fileCount: Math.max(1, r.fileCount),
            });
            const dateSlug = (r.date || "").slice(0, 10);
            const venueSlug =
              r.retailerName && r.retailerName !== "—"
                ? r.retailerName
                : r.name || `recap_${idx + 1}`;
            const prefix = [dateSlug, venueSlug].filter(Boolean).join("_");
            perRecapEntries[idx] = photos.map((p) => ({
              url: p.rawUrl || p.url,
              name: p.rawUrl || p.label || null,
              prefix,
            }));
          } catch {
            perRecapEntries[idx] = [];
          } finally {
            scanned += 1;
            setBulkZipState({
              phase: "scanning",
              done: scanned,
              total: candidates.length,
            });
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(6, candidates.length) }, () =>
          scanWorker(),
        ),
      );

      const allEntries = perRecapEntries.flat();
      if (allEntries.length === 0) {
        showAlert("No downloadable field photos found in selection.", "warning");
        return;
      }

      const zipName = buildBulkRecapPhotosZipFilename({
        brand: useAuthStore.getState().tenantSlug,
        count: selectedIds.size,
      });
      const added = await downloadRecapPhotosZip(allEntries, zipName, {
        concurrency: 8,
        onProgress: (done, total) =>
          setBulkZipState({ phase: "zipping", done, total }),
      });
      if (added === 0) {
        showAlert("Photos could not be downloaded.", "warning");
        return;
      }
      showAlert(
        `Downloaded ${added} photo${added === 1 ? "" : "s"} across ${candidates.length} recap${candidates.length === 1 ? "" : "s"}.`,
        "success",
      );
    } catch (err) {
      showAlert(`Photo .zip failed: ${(err as Error).message}`, "error");
    } finally {
      setBulkZipState(null);
    }
  };

  const generateReport = () => {
    if (selectedIds.size === 0 || isGeneratingReport) return;
    if (selectedIds.size > CAMPAIGN_REPORT_MAX) {
      showAlert(
        `PDF export is limited to ${CAMPAIGN_REPORT_MAX} recaps at a time. Trim your selection.`,
        "warning",
      );
      return;
    }
    const count = selectedIds.size;
    commitReport({
      variables: {
        input: {
          recapIds: orderedSelectedIds,
          includeInternalNotes: !isClient && includeInternalPdfNotes,
        },
      },
      onCompleted: (res) => {
        const payload = res.generateCampaignReportPdf;
        if (payload?.success && payload.fileUrl) {
          const filename = buildBulkRecapPdfFilename({
            brand: useAuthStore.getState().tenantSlug,
            count,
          });
          void openOrDownloadRecapPdf(payload.fileUrl, filename);
          showAlert(
            `PDF ready (${count} recap${count === 1 ? "" : "s"}).`,
            "success",
          );
          onClearSelection();
        } else {
          showAlert(payload?.message ?? "PDF export failed.", "error");
        }
      },
      onError: (err) => showAlert(`PDF export failed: ${err.message}`, "error"),
    });
  };

  const archiveSelected = () => {
    if (selectedIds.size === 0 || isBulkArchiving) return;
    const targets = partitionRecapsForBulkArchive(selectedRecaps, selectedIds);
    const total = targets.recapIds.length + targets.customRecapIds.length;
    if (total === 0) {
      showAlert("Selected recaps are already archived.", "info");
      return;
    }
    setConfirmArchiveTargets(targets);
  };

  const executeArchiveSelected = async () => {
    if (!confirmArchiveTargets || isBulkArchiving) return;
    const targets = confirmArchiveTargets;
    setConfirmArchiveTargets(null);
    setIsBulkArchiving(true);
    let okCount = 0;
    const failures: string[] = [];
    const archiveOne = (
      kind: "legacy" | "custom",
      id: string,
    ): Promise<void> =>
      new Promise((resolve) => {
        const done = (success: boolean, message?: string | null) => {
          if (success) okCount += 1;
          else failures.push(message ?? "archive failed");
          resolve();
        };
        if (kind === "custom") {
          commitArchiveCustomRecap({
            variables: { input: { id, reason: null } },
            onCompleted: (res) =>
              done(
                Boolean(res.archiveCustomRecap?.success),
                res.archiveCustomRecap?.message,
              ),
            onError: (err) => done(false, err.message),
          });
        } else {
          commitArchiveRecap({
            variables: { input: { id, reason: null } },
            onCompleted: (res) =>
              done(
                Boolean(res.archiveRecap?.success),
                res.archiveRecap?.message,
              ),
            onError: (err) => done(false, err.message),
          });
        }
      });
    for (const id of targets.recapIds) await archiveOne("legacy", id);
    for (const id of targets.customRecapIds) await archiveOne("custom", id);
    setIsBulkArchiving(false);
    if (okCount > 0) {
      onClearSelection();
      onRefresh();
    }
    if (failures.length === 0) {
      showAlert(
        `Archived ${okCount} recap${okCount === 1 ? "" : "s"} — kept as proof, hidden from clients.`,
        "success",
      );
    } else if (okCount > 0) {
      showAlert(
        `Archived ${okCount}, failed ${failures.length}: ${failures[0]}`,
        "warning",
      );
    } else {
      showAlert(`Archive failed: ${failures[0] ?? "unknown error"}`, "error");
    }
  };

  return (
    <>
      <div className="spark-floating-bulk-bar fixed bottom-5 inset-x-4 z-30 flex justify-center pointer-events-none">
        <div
          role="region"
          aria-label="Selected recaps actions"
          className="spark-floating-bulk-pill pointer-events-auto flex flex-wrap items-center justify-center gap-2 max-w-[calc(100vw-2rem)]"
        >
          <span className="spark-floating-bulk-count tab-num">
            {selectedIds.size} selected
          </span>
      {selectedIds.size > CAMPAIGN_REPORT_MAX && (
        <span
          className="text-xs"
          style={{ color: "var(--spark-orange)" }}
        >
          · Max {CAMPAIGN_REPORT_MAX} per export
        </span>
      )}
      <button
        type="button"
        onClick={onClearSelection}
        className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
      >
        Clear
      </button>
      <button
        type="button"
        onClick={onToggleSelectAllVisible}
        className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
        title="Select / unselect every recap currently on screen"
      >
        {allVisibleSelected ? "Unselect all" : "Select all"}
      </button>
      {!isClient && (
        <ActionMorphButton
          phase={approvePhase}
          onClick={onApproveSelected}
          disabled={isBulkApproving}
          className="px-3.5 py-1.5 rounded-full text-xs font-semibold disabled:opacity-40 cursor-pointer"
          style={limeBtn}
          pendingLabel="Approving…"
          successLabel="Approved"
        >
          Approve selected
        </ActionMorphButton>
      )}
      {!isClient && (
        <button
          type="button"
          onClick={() => void archiveSelected()}
          disabled={isBulkArchiving || isBulkApproving}
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs disabled:opacity-40 cursor-pointer"
          title="Archive stamps archived_at only — approval is unchanged and no client email is sent"
        >
          {isBulkArchiving ? "Archiving…" : "Archive selected"}
        </button>
      )}
      <CanEdit>
      <button
        type="button"
        onClick={() => setBulkShareOpen(true)}
        disabled={isMarkingShared || selectedShareRecaps.length === 0}
        className="spark-btn-ghost !py-1.5 !px-3 !text-xs disabled:opacity-40 cursor-pointer"
        title="Copy the public links or email them in one digest"
      >
        ↗ Share / Email
      </button>
      </CanEdit>
      <button
        type="button"
        onClick={() => void downloadSelectedPhotos()}
        disabled={
          Boolean(bulkZipState) ||
          selectedIds.size === 0 ||
          selectedIds.size > CAMPAIGN_REPORT_MAX
        }
        className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer disabled:opacity-40"
        title={
          selectedIds.size > CAMPAIGN_REPORT_MAX
            ? `Limit is ${CAMPAIGN_REPORT_MAX} recaps per photo .zip`
            : "Download all field photos from the selected recaps in one .zip"
        }
      >
        {bulkZipState
          ? bulkZipState.phase === "scanning"
            ? `Scanning ${bulkZipState.done}/${bulkZipState.total}…`
            : `Zipping ${bulkZipState.done}/${bulkZipState.total}…`
          : "Photos .zip"}
      </button>
      {!isClient && (
        <button
          type="button"
          onClick={() => setEmailReportOpen(true)}
          disabled={
            isGeneratingReport ||
            selectedIds.size === 0 ||
            selectedIds.size > CAMPAIGN_REPORT_MAX
          }
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs disabled:opacity-40 cursor-pointer"
          title={
            selectedIds.size > CAMPAIGN_REPORT_MAX
              ? `Limit is ${CAMPAIGN_REPORT_MAX} recaps per report`
              : "Email the combined PDF straight to a client"
          }
        >
          Email
        </button>
      )}
      {!isClient && (
        <label
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs cursor-pointer select-none"
          style={{
            border: "1px solid var(--spark-border)",
            color: includeInternalPdfNotes
              ? "var(--spark-text)"
              : "var(--spark-text-secondary)",
            background: includeInternalPdfNotes
              ? "rgba(var(--spark-ink-rgb),0.05)"
              : "transparent",
          }}
          title="Off by default (Client-Safe): hides internal BA retro prompts and expense receipts in the exported PDF"
        >
          <input
            type="checkbox"
            checked={includeInternalPdfNotes}
            onChange={(e) => setIncludeInternalPdfNotes(e.target.checked)}
            className="accent-[var(--spark-lime)]"
          />
          <span>Internal notes</span>
        </label>
      )}
      <button
        type="button"
        onClick={generateReport}
        disabled={
          isGeneratingReport ||
          selectedIds.size === 0 ||
          selectedIds.size > CAMPAIGN_REPORT_MAX
        }
        className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-40"
        style={limeBtn}
        title={
          selectedIds.size > CAMPAIGN_REPORT_MAX
            ? `Limit is ${CAMPAIGN_REPORT_MAX} recaps per PDF export`
            : "Download one combined PDF for the selected recaps"
        }
      >
        {formatBulkDownloadPdfLabel(selectedIds.size, isGeneratingReport)}
      </button>
        </div>
      </div>

      {emailReportOpen && (
        <Suspense fallback={null}>
          <EmailCampaignReportModal
            recapIds={orderedSelectedIds}
            onClose={() => setEmailReportOpen(false)}
            onSent={onClearSelection}
          />
        </Suspense>
      )}

      {bulkShareOpen && selectedShareRecaps.length > 0 && (
        <Suspense fallback={null}>
          <ShareRecapsBulkModal
            recaps={selectedShareRecaps}
            onClose={() => setBulkShareOpen(false)}
            onSent={() => {
              onClearSelection();
              onRefresh();
            }}
            onLinksCopied={onMarkSelectedShared}
          />
        </Suspense>
      )}

      {confirmArchiveTargets ? (
        <SparkConfirm
          tone="danger"
          kicker="Bulk archive"
          title={`Archive ${confirmArchiveTargets.recapIds.length + confirmArchiveTargets.customRecapIds.length} recap${confirmArchiveTargets.recapIds.length + confirmArchiveTargets.customRecapIds.length === 1 ? "" : "s"}?`}
          body="They stay on file as proof, leave Needs review, and are hidden from clients. Approval status is unchanged and no client email is sent."
          confirmLabel="Archive recaps"
          busy={isBulkArchiving}
          onConfirm={() => void executeArchiveSelected()}
          onCancel={() => setConfirmArchiveTargets(null)}
        />
      ) : null}
    </>
  );
}
