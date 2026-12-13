import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Pause,
  Pencil,
  Play,
  Plus,
  Table2,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { escapeCsvCell } from "@/lib/sparkChart";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";

const LazyQrCodeCanvas = lazy(() => import("@/shared/LazyQrCodeCanvas"));
import SparkEmptyState from "@/shared/SparkEmptyState";
import { ReceiptsQuery } from "@/api/queries/ReceiptsQuery";
import type { ReceiptsQuery as ReceiptsQueryType } from "@api/queries/__generated__/ReceiptsQuery.graphql";
import { ReceiptCampaignsQuery } from "@/api/queries/ReceiptCampaignsQuery";
import type {
  ReceiptCampaignsQuery as ReceiptCampaignsQueryType,
  ReceiptCampaignsQuery$data,
} from "@api/queries/__generated__/ReceiptCampaignsQuery.graphql";
import { ReviewReceiptMutation } from "@/api/mutations/ReviewReceiptMutation";
import type { ReviewReceiptMutation as ReviewReceiptMutationType } from "@api/mutations/__generated__/ReviewReceiptMutation.graphql";
import { MarkReceiptPaidMutation } from "@/api/mutations/MarkReceiptPaidMutation";
import type { MarkReceiptPaidMutation as MarkReceiptPaidMutationType } from "@api/mutations/__generated__/MarkReceiptPaidMutation.graphql";
import { CreateReceiptCampaignMutation } from "@/api/mutations/CreateReceiptCampaignMutation";
import type { CreateReceiptCampaignMutation as CreateReceiptCampaignMutationType } from "@api/mutations/__generated__/CreateReceiptCampaignMutation.graphql";
import { UpdateReceiptCampaignMutation } from "@/api/mutations/UpdateReceiptCampaignMutation";
import type { UpdateReceiptCampaignMutation as UpdateReceiptCampaignMutationType } from "@api/mutations/__generated__/UpdateReceiptCampaignMutation.graphql";
import { DeleteReceiptCampaignMutation } from "@/api/mutations/DeleteReceiptCampaignMutation";
import type { DeleteReceiptCampaignMutation as DeleteReceiptCampaignMutationType } from "@api/mutations/__generated__/DeleteReceiptCampaignMutation.graphql";
import { RunReceiptOcrMutation } from "@/api/mutations/RunReceiptOcrMutation";
import type { RunReceiptOcrMutation as RunReceiptOcrMutationType } from "@api/mutations/__generated__/RunReceiptOcrMutation.graphql";
import {
  BulkApproveCleanReceiptsMutation,
  BulkMarkReceiptsPaidMutation,
  ExportReceiptsPaypalMassPayCsvMutation,
} from "@/api/mutations/ReceiptBulkMutations";
import type { ReceiptBulkMutationsBulkApproveCleanReceiptsMutation as BulkApproveCleanType } from "@api/mutations/__generated__/ReceiptBulkMutationsBulkApproveCleanReceiptsMutation.graphql";
import type { ReceiptBulkMutationsBulkMarkReceiptsPaidMutation as BulkMarkPaidType } from "@api/mutations/__generated__/ReceiptBulkMutationsBulkMarkReceiptsPaidMutation.graphql";
import type { ReceiptBulkMutationsExportReceiptsPaypalMassPayCsvMutation as ExportMassPayType } from "@api/mutations/__generated__/ReceiptBulkMutationsExportReceiptsPaypalMassPayCsvMutation.graphql";
import { fetchQuery } from "react-relay";
import environment from "@/api/relay/environment";
import { UploadUrlQuery } from "@/api/queries/UploadUrlQuery";
import type { UploadUrlQuery as UploadUrlQueryType } from "@/api/queries/__generated__/UploadUrlQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { downloadRebateTableTentPng } from "@/utils/rebateTableTent";
const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
import { receiptCampaignPublicUrl } from "@/utils/publicHosts";
import { inkRgba } from "@/theme/chartInk";
import {
  filterPendingByPrecheck,
  normalizePrecheckStatus,
  pickAutoOcrCandidateIds,
  precheckBadgeMeta,
  summarizePendingPrechecks,
  type PendingTriageFilter,
  type PrecheckStatus,
} from "./receiptPrecheck";

/**
 * Upload a single File to GCS and return its blob name, or throw. Mirrors
 * chatAttachments.ts's uploadChatAttachment — same getUploadUrl → signed
 * PUT flow, scoped under receipt-campaign-images/ instead of chat_attachments/.
 */
async function uploadCampaignImage(
  file: File,
  kind: "hero" | "product",
): Promise<string> {
  const contentType = file.type || "application/octet-stream";
  const stamp = Date.now();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const path = `receipt-campaign-images/${kind}/${stamp}-${safeName}`;

  const data = await fetchQuery<UploadUrlQueryType>(environment, UploadUrlQuery, {
    filePath: path,
    contentType,
  }).toPromise();

  const url = data?.getUploadUrl?.uploadUrl;
  const blobName = data?.getUploadUrl?.blobName ?? path;
  if (!url) throw new Error("No signed upload URL returned");

  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);

  return blobName;
}

/**
 * Spark v2 — Consumer rebate campaigns (GoToAisle / Vizer style).
 *
 * Replaces the old per-event receipt-upload flow with always-on per-client
 * campaigns. A brand runs a campaign; consumers upload a purchase receipt
 * via the public no-login page (/c/<slug>) along with their PayPal handle;
 * an admin validates it, then pays a fixed reward via PayPal and marks it
 * paid. Spark itself never moves money — the pay button opens PayPal, then
 * the admin confirms with "Mark paid".
 *
 * The dashboard lists campaigns (share link + reward + active toggle +
 * counts) and, when one is selected, its submissions queue with tabs:
 * Pending / Awaiting payout / Paid / Rejected.
 *
 * Visual style mirrors SparkRecapsList (spark-card / chip / mono tokens) —
 * dark theme, lime accent.
 */

// Server caps the receipts list; we pull one bounded page per campaign and
// filter by tab. Receipt volume per campaign is bounded, so a single page
// keeps the queue simple without a "load more".
const FETCH_ALL = 1000;

// Public share link for a campaign — the no-login upload page route.
const campaignShareUrl = (slug: string): string =>
  receiptCampaignPublicUrl(slug);

type Campaign = ReceiptCampaignsQuery$data["receiptCampaigns"][number];

// Queue tabs map to the receipts query filters {status, paid}.
type TabKey = "pending" | "awaiting" | "paid" | "rejected";

const TABS: { key: TabKey; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "awaiting", label: "Awaiting payout" },
  { key: "paid", label: "Paid" },
  { key: "rejected", label: "Rejected" },
];

// Translate a tab into the server filter shape. "Awaiting payout" is
// validated + unpaid; "Paid" is paid=true regardless of status.
const tabFilters = (
  tab: TabKey,
): { status: string | null; paid: boolean | null } => {
  switch (tab) {
    case "pending":
      return { status: "pending", paid: null };
    case "awaiting":
      return { status: "validated", paid: false };
    case "paid":
      return { status: null, paid: true };
    case "rejected":
      return { status: "rejected", paid: null };
  }
};

type Receipt = {
  id: string;
  uuid: string;
  status: string;
  submittedAt: string | null;
  consumerName: string | null;
  consumerEmail: string | null;
  consumerPhone: string | null;
  storeName: string | null;
  purchaseDate: string | null;
  amount: string | null;
  product: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  publicUrl: string | null;
  reviewedByName: string | null;
  payoutHandle: string | null;
  rewardAmount: string | null;
  paidAt: string | null;
  payoutLink: string | null;
  isFlagged: boolean;
  flagReason: string | null;
  ocrStore: string | null;
  ocrAmount: string | null;
  ocrDate: string | null;
  ocrText: string | null;
  ocrRanAt: string | null;
  precheckStatus: PrecheckStatus;
  precheckSummary: string;
  matchedProduct: string | null;
};

// Local overrides applied after a review / payout / OCR run so the row
// updates in place without a refetch.
type ReceiptOverride = {
  status?: string;
  reviewNote?: string | null;
  paidAt?: string | null;
  payoutLink?: string | null;
  rewardAmount?: string | null;
  isFlagged?: boolean;
  flagReason?: string | null;
  ocrStore?: string | null;
  ocrAmount?: string | null;
  ocrDate?: string | null;
  ocrText?: string | null;
  ocrRanAt?: string | null;
  precheckStatus?: PrecheckStatus;
  precheckSummary?: string;
  matchedProduct?: string | null;
};

const formatDateTime = (raw: string | null | undefined): string => {
  if (!raw) return "";
  try {
    return new Date(raw).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return raw;
  }
};

const formatDate = (raw: string | null | undefined): string => {
  if (!raw) return "";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

// rewardAmount arrives as a numeric string like "5.00"; render "$5.00".
const formatMoney = (raw: string | null | undefined): string => {
  if (raw == null) return "";
  const trimmed = String(raw).trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("$")) return trimmed;
  const n = Number(trimmed);
  return Number.isFinite(n) ? `$${n.toFixed(2)}` : trimmed;
};

// Map a status string to a chip tone + label.
const statusChip = (status: string): { cls: string; label: string } => {
  switch (status) {
    case "validated":
      return { cls: "chip chip-lime", label: "VALIDATED" };
    case "rejected":
      return { cls: "chip chip-orange", label: "REJECTED" };
    case "pending":
      return { cls: "chip chip-gold", label: "PENDING" };
    default:
      return { cls: "chip chip-gold", label: status.toUpperCase() };
  }
};

const inputStyle: React.CSSProperties = {
  padding: "0.75rem 0.95rem",
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
  outline: "none",
};

const limeButton: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

const ghostButton: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

// Parse a money-ish string ("12.50", "$12.50") to a finite number, else null.
const parseMoney = (raw: string | null | undefined): number | null => {
  if (raw == null) return null;
  const n = Number(String(raw).trim().replace(/^\$/, ""));
  return Number.isFinite(n) ? n : null;
};

// ─── Copyable share link ───────────────────────────────────────────────
const ShareLink: React.FC<{ slug: string }> = ({ slug }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const url = campaignShareUrl(slug);
  const [copied, setCopied] = useState(false);

  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showAlert(
        "Couldn't reach the clipboard — copy the link manually.",
        "warning",
      );
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        readOnly
        value={url}
        onClick={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLInputElement).select();
        }}
        className="rounded-xl text-xs flex-1 mono"
        style={{ ...inputStyle, minWidth: 200, padding: "0.5rem 0.7rem" }}
      />
      <button
        type="button"
        onClick={copy}
        className="px-3 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
        style={{
          background: copied ? "rgba(95,184,239,0.18)" : "transparent",
          color: copied ? "var(--spark-sky)" : "var(--spark-text)",
          border: `1px solid ${
            copied ? "rgba(95,184,239,0.5)" : "var(--spark-border)"
          }`,
        }}
      >
        {copied ? (
          <>
            <Check size={14} strokeWidth={2} aria-hidden />
            <span>Copied</span>
          </>
        ) : (
          "Copy"
        )}
      </button>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="px-3 py-2 rounded-xl text-xs font-semibold shrink-0"
        style={ghostButton}
      >
        ↗ Open
      </a>
    </div>
  );
};

// ─── Rendered QR + PNG download ────────────────────────────────────────
// Renders the public campaign URL as a scannable QR on a white rounded
// background and exports either the bare QR PNG or a 4×6 printable table tent.
const QrPanel: React.FC<{
  slug: string;
  campaignName?: string;
  headline?: string | null;
  rewardLabel?: string;
  product?: string | null;
}> = ({ slug, campaignName, headline, rewardLabel, product }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const url = campaignShareUrl(slug);
  const wrapRef = useRef<HTMLDivElement>(null);

  const download = (e: React.MouseEvent) => {
    e.stopPropagation();
    // QRCodeCanvas renders a single <canvas>; grab it from the wrapper so
    // we don't need to juggle a forwarded ref through the typed component.
    const canvas = wrapRef.current?.querySelector("canvas");
    if (!canvas) {
      showAlert("QR isn't ready yet — try again in a moment.", "warning");
      return;
    }
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${slug}-qr.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      showAlert("Couldn't export the QR image.", "error");
    }
  };

  const downloadTableTent = (e: React.MouseEvent) => {
    e.stopPropagation();
    const canvas = wrapRef.current?.querySelector("canvas");
    if (!canvas) {
      showAlert("QR isn't ready yet — try again in a moment.", "warning");
      return;
    }
    const brandLabel = tenantSlug ? tenantSlug.replace(/[-_]+/g, " ") : null;
    const ok = downloadRebateTableTentPng({
      qrCanvas: canvas,
      slug,
      brandName: brandLabel,
      campaignName: campaignName || slug,
      headline: headline || null,
      rewardLabel: rewardLabel || "",
      product: product || null,
      shareUrl: url,
    });
    if (ok) {
      showAlert("Printable 4×6 table-tent QR sign downloaded.", "success");
    } else {
      showAlert("Couldn't export the table-tent sign.", "error");
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div
        ref={wrapRef}
        className="rounded-xl shrink-0 grid place-items-center"
        style={{ background: "#ffffff", padding: 8 }}
      >
        <Suspense fallback={<div className="w-[104px] h-[104px]" />}>
          <LazyQrCodeCanvas
            value={url}
            size={104}
            bgColor="#ffffff"
            fgColor="#0a0d09"
            level="M"
            marginSize={1}
          />
        </Suspense>
      </div>
      <div className="min-w-0">
        <p
          className="mono text-[10px] uppercase"
          style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
        >
          Scan to open the public page
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={download}
            className="px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
            style={ghostButton}
          >
            <Download size={14} strokeWidth={1.85} aria-hidden />
            <span>Download QR</span>
          </button>
          <button
            type="button"
            onClick={downloadTableTent}
            className="px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
            style={ghostButton}
          >
            <Download size={14} strokeWidth={1.85} aria-hidden />
            <span>Download Table Tent</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Confirm dialog ────────────────────────────────────────────────────
// Compact overlay: title + one sentence + stacked lime/orange + cancel.
const ConfirmDialog = LazySparkConfirm;

// ─── Count tile (fused hairline cell) ──────────────────────────────────
const CountTile: React.FC<{
  label: string;
  value: number;
  tone?: string;
}> = ({ label, value, tone }) => (
  <div className="px-2.5 py-2 text-center" style={{ borderColor: "var(--spark-border)" }}>
    <p
      className="display text-xl font-bold tab-num"
      style={{ color: tone ?? "var(--spark-text)", lineHeight: 1.1 }}
    >
      {value}
    </p>
    <p
      className="text-[11px] font-medium mt-0.5"
      style={{ color: "var(--spark-text-meta)" }}
    >
      {label}
    </p>
  </div>
);

// ─── Budget cap progress ───────────────────────────────────────────────
// Shown only when a campaign has a budgetCap (budgetRemaining is non-null).
// Renders paid-of-cap progress, the committed-but-unpaid amount, and a
// "Budget reached" note when nothing is left.
const BudgetBar: React.FC<{ campaign: Campaign }> = ({ campaign }) => {
  const cap = parseMoney(campaign.budgetCap);
  const paid = parseMoney(campaign.totalPaid) ?? 0;
  const committed = parseMoney(campaign.totalCommitted) ?? 0;
  const remaining = parseMoney(campaign.budgetRemaining);
  const reached = remaining != null && remaining <= 0;
  const pct =
    cap && cap > 0 ? Math.min(100, Math.max(0, (paid / cap) * 100)) : 0;

  return (
    <div
      className="mt-4 pt-4"
      style={{ borderTop: "1px solid var(--spark-border)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="label-mini">BUDGET</p>
        <p
          className="mono text-[11px]"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Paid {formatMoney(campaign.totalPaid)} of {formatMoney(campaign.budgetCap)}
        </p>
      </div>
      <div
        className="mt-2 h-2 w-full rounded-full overflow-hidden"
        style={{ background: inkRgba(0.08) }}
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: reached ? "var(--spark-orange)" : "var(--spark-lime)",
            transition: "width 240ms ease",
          }}
        />
      </div>
      {committed > 0 && (
        <p
          className="mono text-[10px] mt-1.5"
          style={{ letterSpacing: "0.08em", color: "var(--spark-text-meta)" }}
        >
          {formatMoney(campaign.totalCommitted)} awaiting payout
        </p>
      )}
      {reached && (
        <p
          className="mono text-[10px] mt-1.5"
          style={{ letterSpacing: "0.08em", color: "var(--spark-text-meta)" }}
        >
          Budget reached
        </p>
      )}
    </div>
  );
};

// ─── Campaign card ─────────────────────────────────────────────────────
const CampaignCard: React.FC<{
  campaign: Campaign;
  selected: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onToggleActive: (next: boolean) => void;
  onDelete: () => void;
  toggling: boolean;
  deleting: boolean;
}> = ({
  campaign,
  selected,
  onSelect,
  onEdit,
  onToggleActive,
  onDelete,
  toggling,
  deleting,
}) => {
  const hasBudget = campaign.budgetRemaining != null;
  return (
    <div
      onClick={onSelect}
      className="spark-card hov p-5 cursor-pointer"
      style={
        selected
          ? { borderColor: "var(--spark-lime)", boxShadow: "0 0 0 1px var(--spark-lime)" }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-base truncate" title={campaign.name}>
            {campaign.name}
          </p>
          <p
            className="mono text-[10px] uppercase mt-1"
            style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}
          >
            {formatMoney(campaign.rewardAmount)} reward
            {campaign.product ? ` · ${campaign.product}` : ""}
          </p>
        </div>
        <span
          className={
            campaign.isActive ? "chip chip-lime shrink-0" : "chip chip-gold shrink-0"
          }
        >
          {campaign.isActive ? "ACTIVE" : "PAUSED"}
        </span>
      </div>

      {campaign.headline && (
        <p className="text-sm mt-2" style={{ color: "var(--spark-text-secondary)" }}>
          {campaign.headline}
        </p>
      )}

      <div className="mt-4" onClick={(e) => e.stopPropagation()}>
        <QrPanel
          slug={campaign.slug}
          campaignName={campaign.name}
          headline={campaign.headline}
          rewardLabel={formatMoney(campaign.rewardAmount)}
          product={campaign.product}
        />
      </div>

      <div className="mt-4">
        <ShareLink slug={campaign.slug} />
      </div>

      <div
        className="grid grid-cols-4 divide-x rounded-xl overflow-hidden mt-4"
        style={{
          background: inkRgba(0.025),
          border: "1px solid var(--spark-border)",
        }}
      >
        <CountTile label="Total" value={campaign.receiptsCount} />
        <CountTile
          label="Pending"
          value={campaign.pendingCount}
          tone="var(--spark-warn-badge-ink)"
        />
        <CountTile
          label="Validated"
          value={campaign.validatedCount}
          tone="var(--spark-lime)"
        />
        <CountTile
          label="Paid"
          value={campaign.paidCount}
          tone="var(--spark-sky)"
        />
      </div>

      {hasBudget && <BudgetBar campaign={campaign} />}

      <div
        className="flex items-center justify-between gap-3 mt-4 pt-4"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleActive(!campaign.isActive);
          }}
          disabled={toggling}
          className="mono text-[11px] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            letterSpacing: "0.12em",
            color: campaign.isActive ? "var(--spark-orange)" : "var(--spark-lime)",
          }}
        >
          {toggling ? (
            "…"
          ) : campaign.isActive ? (
            <>
              <Pause size={14} strokeWidth={1.85} aria-hidden />
              <span>PAUSE CAMPAIGN</span>
            </>
          ) : (
            <>
              <Play size={14} strokeWidth={1.85} aria-hidden />
              <span>ACTIVATE</span>
            </>
          )}
        </button>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-secondary)" }}
          >
            <Pencil size={14} strokeWidth={1.85} aria-hidden />
            <span>EDIT</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            disabled={deleting}
            className="mono text-[11px] disabled:opacity-40"
            style={{ letterSpacing: "0.12em", color: "var(--spark-orange)" }}
          >
            {deleting ? "…" : "DELETE"}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Campaign create / edit modal ──────────────────────────────────────
const CampaignFormModal: React.FC<{
  tenantId: string | null;
  existing: Campaign | null;
  onClose: () => void;
  onSaved: () => void;
}> = ({ tenantId, existing, onClose, onSaved }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [name, setName] = useState(existing?.name ?? "");
  const [reward, setReward] = useState(
    existing ? stripMoney(existing.rewardAmount) : "",
  );
  const [headline, setHeadline] = useState(existing?.headline ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [product, setProduct] = useState(existing?.product ?? "");
  const [payoutNote, setPayoutNote] = useState(existing?.payoutNote ?? "");
  const [slug, setSlug] = useState(existing?.slug ?? "");
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  const [budgetCap, setBudgetCap] = useState(
    existing ? stripMoney(existing.budgetCap) : "",
  );
  // Blob name once uploaded; undefined = leave unchanged (edit) / none (create).
  // Preview URL shows the just-picked file immediately, or the campaign's
  // existing image while nothing new has been picked yet.
  const [heroImage, setHeroImage] = useState<string | undefined>(undefined);
  const [heroImagePreview, setHeroImagePreview] = useState(
    existing?.heroImage ?? "",
  );
  const [productImage, setProductImage] = useState<string | undefined>(
    undefined,
  );
  const [productImagePreview, setProductImagePreview] = useState(
    existing?.productImage ?? "",
  );
  const [uploadingHero, setUploadingHero] = useState(false);
  const [uploadingProduct, setUploadingProduct] = useState(false);

  const onPickImage = async (
    file: File | null,
    kind: "hero" | "product",
  ) => {
    if (!file) return;
    const setBusy = kind === "hero" ? setUploadingHero : setUploadingProduct;
    const setBlob = kind === "hero" ? setHeroImage : setProductImage;
    const setPreview =
      kind === "hero" ? setHeroImagePreview : setProductImagePreview;
    setBusy(true);
    setPreview(URL.createObjectURL(file));
    try {
      const blobName = await uploadCampaignImage(file, kind);
      setBlob(blobName);
    } catch (e) {
      showAlert(`Image upload failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const [createCommit, creating] = useMutation<CreateReceiptCampaignMutationType>(
    CreateReceiptCampaignMutation,
  );
  const [updateCommit, updating] = useMutation<UpdateReceiptCampaignMutationType>(
    UpdateReceiptCampaignMutation,
  );
  const inFlight = creating || updating || uploadingHero || uploadingProduct;

  const save = () => {
    if (inFlight) return;
    if (!name.trim()) {
      showAlert("Give the campaign a name.", "warning");
      return;
    }
    // Reward is sent as a Float (dollars). Leave undefined if blank so the
    // server keeps its default / existing value.
    const rewardNum = reward.trim() === "" ? undefined : Number(reward.trim());
    if (rewardNum !== undefined && !Number.isFinite(rewardNum)) {
      showAlert("Reward amount must be a number (e.g. 5 or 5.00).", "warning");
      return;
    }
    // Budget cap is an optional Float (dollars). Blank clears it (null);
    // a non-numeric value is rejected.
    const budgetTrimmed = budgetCap.trim();
    const budgetNum = budgetTrimmed === "" ? undefined : Number(budgetTrimmed);
    if (budgetNum !== undefined && !Number.isFinite(budgetNum)) {
      showAlert("Budget cap must be a number (e.g. 500 or 500.00).", "warning");
      return;
    }

    if (existing) {
      updateCommit({
        variables: {
          input: {
            id: existing.id,
            name: name.trim(),
            rewardAmount: rewardNum ?? null,
            headline: headline.trim() || null,
            description: description.trim() || null,
            product: product.trim() || null,
            payoutNote: payoutNote.trim() || null,
            slug: slug.trim() || null,
            isActive,
            budgetCap: budgetNum ?? null,
            heroImage: heroImage ?? null,
            productImage: productImage ?? null,
          },
        },
        onCompleted: (res) => {
          const payload = res.updateReceiptCampaign;
          if (payload?.success) {
            showAlert(payload.message || "Campaign updated.", "success");
            onSaved();
            onClose();
          } else {
            showAlert(payload?.message ?? "Couldn't update the campaign.", "error");
          }
        },
        onError: (err) => showAlert(`Update failed: ${err.message}`, "error"),
      });
    } else {
      createCommit({
        variables: {
          input: {
            tenantId,
            name: name.trim(),
            rewardAmount: rewardNum ?? null,
            headline: headline.trim() || null,
            description: description.trim() || null,
            product: product.trim() || null,
            payoutNote: payoutNote.trim() || null,
            slug: slug.trim() || null,
            isActive,
            budgetCap: budgetNum ?? null,
            heroImage: heroImage ?? null,
            productImage: productImage ?? null,
          },
        },
        onCompleted: (res) => {
          const payload = res.createReceiptCampaign;
          if (payload?.success) {
            showAlert(payload.message || "Campaign created.", "success");
            onSaved();
            onClose();
          } else {
            showAlert(payload?.message ?? "Couldn't create the campaign.", "error");
          }
        },
        onError: (err) => showAlert(`Create failed: ${err.message}`, "error"),
      });
    }
  };

  return (
    <Suspense fallback={null}>
    <LazySparkOverlay
      onClose={onClose}
      saving={inFlight}
      size="lg"
      label={existing ? "Edit campaign" : "New campaign"}
    >
      <div className="max-h-[82vh] overflow-y-auto">
        <div
          className="flex items-center justify-between pb-4"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <h2 className="display text-xl font-bold">
            {existing ? "Edit campaign" : "New campaign"}
          </h2>
          <button
            type="button"
            disabled={inFlight}
            onClick={onClose}
            className="mono text-[11px] disabled:opacity-50"
            style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}
          >
            ✕ CLOSE
          </button>
        </div>

        <div className="p-6 space-y-4">
          <Field label="Campaign name *">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Liquid Death $5 Back"
              className="w-full rounded-xl text-sm"
              style={inputStyle}
            />
          </Field>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Reward amount ($)">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={reward}
                onChange={(e) => setReward(e.target.value)}
                placeholder="5.00"
                className="w-full rounded-xl text-sm"
                style={inputStyle}
              />
            </Field>
            <Field label="Product">
              <input
                type="text"
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                placeholder="What must they buy?"
                className="w-full rounded-xl text-sm"
                style={inputStyle}
              />
            </Field>
          </div>

          <Field label="Budget cap ($, optional)">
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={budgetCap}
              onChange={(e) => setBudgetCap(e.target.value)}
              placeholder="Total to spend on this campaign — leave blank for no cap."
              className="w-full rounded-xl text-sm"
              style={inputStyle}
            />
          </Field>

          <Field label="Headline">
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Shown big on the public page (e.g. Get $5 back)"
              className="w-full rounded-xl text-sm"
              style={inputStyle}
            />
          </Field>

          <Field label="Description">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Short blurb shown under the headline."
              className="w-full rounded-xl text-sm"
              style={inputStyle}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Hero image">
              <ImagePickerField
                previewUrl={heroImagePreview}
                uploading={uploadingHero}
                onPick={(f) => onPickImage(f, "hero")}
                emptyLabel="Upload banner"
              />
              <p className="text-[10px] mt-1" style={{ color: "var(--spark-text-meta)" }}>
                Wide lifestyle/brand photo shown above the fold.
              </p>
            </Field>
            <Field label="Product image">
              <ImagePickerField
                previewUrl={productImagePreview}
                uploading={uploadingProduct}
                onPick={(f) => onPickImage(f, "product")}
                emptyLabel="Upload product shot"
              />
              <p className="text-[10px] mt-1" style={{ color: "var(--spark-text-meta)" }}>
                Smaller decorative product/can photo.
              </p>
            </Field>
          </div>

          <Field label="Payout note">
            <input
              type="text"
              value={payoutNote}
              onChange={(e) => setPayoutNote(e.target.value)}
              placeholder="Internal note for this campaign's payouts (optional)."
              className="w-full rounded-xl text-sm"
              style={inputStyle}
            />
          </Field>

          <Field label="Custom slug">
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="Leave blank to auto-generate from the name."
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="w-full rounded-xl text-sm mono"
              style={inputStyle}
            />
            {slug.trim() && (
              <p
                className="mono text-[10px] mt-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {campaignShareUrl(slug.trim())}
              </p>
            )}
          </Field>

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded cursor-pointer"
              style={{ accentColor: "var(--spark-text)" }}
            />
            <span className="text-sm" style={{ color: "var(--spark-text)" }}>
              Active — accept submissions on the public page
            </span>
          </label>
        </div>

        <div
          className="px-6 py-4 flex justify-end gap-3"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <button
            type="button"
            disabled={inFlight}
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={ghostButton}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={inFlight}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-40"
            style={limeButton}
          >
            {inFlight
              ? "Saving…"
              : existing
                ? "Save changes"
                : "Create campaign"}
          </button>
        </div>
      </div>
    </LazySparkOverlay>
    </Suspense>
  );
};

// Tiny inline spinner used inside buttons while a mutation is in flight.
const Spinner: React.FC = () => (
  <span
    aria-hidden
    className="inline-block rounded-full align-[-1px] animate-spin"
    style={{
      width: 10,
      height: 10,
      border: "2px solid currentColor",
      borderTopColor: "transparent",
    }}
  />
);

// Build the muted "OCR: Store X · $Y · date" comparison line, or null if
// nothing has been read off the image yet.
const ocrSummary = (receipt: Receipt): string | null => {
  const parts = [
    receipt.ocrStore,
    receipt.ocrAmount ? formatMoney(receipt.ocrAmount) : null,
    receipt.ocrDate,
  ].filter((p): p is string => Boolean(p && String(p).trim()));
  if (parts.length === 0) return null;
  return `OCR: ${parts.join(" · ")}`;
};

// ─── Receipt card (within a campaign queue) ────────────────────────────
const ReceiptCard: React.FC<{
  receipt: Receipt;
  onReview: (status: "validated" | "rejected", note: string) => void;
  onMarkPaid: () => void;
  onOcr: () => void;
  busy: boolean;
  ocrBusy: boolean;
}> = ({ receipt, onReview, onMarkPaid, onOcr, busy, ocrBusy }) => {
  const chip = statusChip(receipt.status);
  const [note, setNote] = useState(receipt.reviewNote ?? "");
  const [noteOpen, setNoteOpen] = useState(() =>
    Boolean((receipt.reviewNote ?? "").trim()),
  );
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const showNoteBox = noteOpen || note.trim().length > 0;
  const isPaid = Boolean(receipt.paidAt);
  const isPending = receipt.status === "pending";
  const awaitingPayout = receipt.status === "validated" && !isPaid;
  const reward = formatMoney(receipt.rewardAmount);
  const handle = receipt.payoutHandle?.trim() ?? "";
  const ocrLine = ocrSummary(receipt);
  const ocrRan = Boolean(receipt.ocrRanAt) || ocrLine != null;
  const badge = precheckBadgeMeta(receipt.precheckStatus);
  const effectiveStore =
    receipt.storeName || receipt.ocrStore || "Unknown store";
  const effectiveDate = receipt.purchaseDate || receipt.ocrDate;
  const effectiveAmount = receipt.amount || receipt.ocrAmount;
  const effectiveProduct = receipt.product || receipt.matchedProduct;
  const usedOcrFallback =
    (!receipt.storeName && Boolean(receipt.ocrStore)) ||
    (!receipt.purchaseDate && Boolean(receipt.ocrDate)) ||
    (!receipt.amount && Boolean(receipt.ocrAmount)) ||
    (!receipt.product && Boolean(receipt.matchedProduct));
  const summaryText = receipt.precheckSummary || receipt.flagReason || "";
  const summaryColor =
    receipt.precheckStatus === "matched"
      ? "var(--spark-ok-ink, #1f5132)"
      : receipt.precheckStatus === "duplicate"
        ? "var(--spark-warn-badge-ink)"
        : receipt.precheckStatus === "wrong_item"
          ? "var(--spark-orange)"
          : "var(--spark-text-meta)";

  return (
    <div className="spark-card overflow-hidden">
      <div className="grid sm:grid-cols-[160px_1fr] gap-0">
        {/* Photo */}
        <div
          className="relative grid place-items-center"
          style={{
            minHeight: 160,
            background:
              "radial-gradient(circle at 50% 50%, rgba(var(--spark-accent-rgb),0.08), transparent 70%)",
            borderRight: "1px solid var(--spark-border)",
          }}
        >
          {receipt.publicUrl ? (
            <a
              href={receipt.publicUrl}
              target="_blank"
              rel="noreferrer"
              className="absolute inset-0"
              title="Open full image"
            >
              <RecapPhotoImg
                displayUrl={receipt.publicUrl}
                rawUrl={receipt.publicUrl}
                width="full"
                alt="Receipt"
                className="w-full h-full object-cover"
              />
            </a>
          ) : (
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              No image
            </span>
          )}
          <span
            className="absolute top-2 left-2 mono text-[11px] font-medium tab-num"
            style={{
              letterSpacing: "0.06em",
              color: "#ffffff",
              background: "rgba(10, 11, 13, 0.72)",
              padding: "2px 7px",
              borderRadius: 999,
            }}
          >
            RC-{receipt.uuid.slice(-4).toUpperCase()}
          </span>
        </div>

        {/* Body */}
        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-sm truncate">
                {receipt.consumerName || "Anonymous"}
              </p>
              <p
                className="text-xs truncate"
                style={{ color: "var(--spark-text-meta)" }}
                title={receipt.consumerEmail || receipt.consumerPhone || undefined}
              >
                {receipt.consumerEmail || receipt.consumerPhone || "—"}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <span className={chip.cls}>{chip.label}</span>
              <span
                className="mono inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px]"
                style={{
                  letterSpacing: "0.06em",
                  background: badge.bg,
                  border: `1px solid ${badge.border}`,
                  color: badge.color,
                }}
                title={summaryText || badge.label}
              >
                {ocrBusy ? (
                  <>
                    <Spinner /> Scanning receipt…
                  </>
                ) : (
                  badge.label
                )}
              </span>
            </div>
          </div>

          {summaryText && (
            <p className="text-[11px] mt-1.5" style={{ color: summaryColor }}>
              {summaryText}
            </p>
          )}

          <div
            className="mono text-[10px] uppercase mt-2"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            {effectiveStore}
            {effectiveDate ? ` · ${formatDate(effectiveDate)}` : ""}
            {effectiveAmount ? ` · ${formatMoney(effectiveAmount)}` : ""}
            {effectiveProduct ? ` · ${effectiveProduct}` : ""}
            {usedOcrFallback ? " · VIA OCR" : ""}
          </div>

          {/* OCR comparison + admin trigger */}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {ocrLine && (
              <span
                className="mono text-[10px]"
                style={{ letterSpacing: "0.06em", color: "var(--spark-text-meta)" }}
                title={receipt.ocrText || undefined}
              >
                {ocrLine}
              </span>
            )}
            <button
              type="button"
              onClick={onOcr}
              disabled={ocrBusy}
              className="mono inline-flex items-center gap-1.5 text-[10px] disabled:opacity-50"
              style={{
                letterSpacing: "0.1em",
                color: "var(--spark-sky)",
              }}
              title="Read the receipt image with OCR and fill the OCR fields"
            >
              {ocrBusy ? (
                <>
                  <Spinner /> READING…
                </>
              ) : (
                <>{ocrRan ? "RE-RUN OCR" : "AUTO-READ (OCR)"}</>
              )}
            </button>
          </div>

          {/* PayPal handle */}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className="mono inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px]"
              style={{
                letterSpacing: "0.04em",
                background: "rgba(95,184,239,0.10)",
                border: "1px solid rgba(95,184,239,0.30)",
                color: "var(--spark-sky)",
              }}
              title="Consumer's PayPal handle"
            >
              PayPal: {handle || "—"}
            </span>
            {reward && (
              <span
                className="mono text-[11px]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Reward {reward}
              </span>
            )}
          </div>

          {receipt.submittedAt && (
            <p
              className="text-xs tab-num mt-2"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Submitted {formatDateTime(receipt.submittedAt)}
            </p>
          )}

          {/* Actions */}
          {isPending && (
            <div className="mt-3 space-y-2">
              {showNoteBox ? (
                <textarea
                  ref={noteInputRef}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Optional note (e.g. wrong product, blurry photo)…"
                  className="spark-input w-full rounded-lg px-3 py-2 text-xs focus:outline-none"
                />
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (showNoteBox && !note.trim()) {
                      setNoteOpen(false);
                    } else {
                      setNoteOpen(true);
                      window.setTimeout(() => noteInputRef.current?.focus(), 0);
                    }
                  }}
                  aria-expanded={showNoteBox}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer spark-row-hover"
                  style={{
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <Plus size={12} strokeWidth={2} aria-hidden />
                  <span>{showNoteBox && !note.trim() ? "Hide note" : "Note"}</span>
                </button>
                <div className="flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (!showNoteBox) {
                        setNoteOpen(true);
                        window.setTimeout(() => noteInputRef.current?.focus(), 0);
                        return;
                      }
                      onReview("rejected", note);
                    }}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 cursor-pointer"
                    style={{
                      background: "rgba(239,90,42,0.12)",
                      color: "var(--spark-orange)",
                      border: "1px solid rgba(239,90,42,0.5)",
                    }}
                  >
                    {busy ? "…" : showNoteBox ? "Confirm reject" : "Reject"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onReview("validated", note)}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                    style={limeButton}
                  >
                    {busy ? (
                      "…"
                    ) : (
                      <>
                        <Check size={14} strokeWidth={2} aria-hidden />
                        <span>Validate</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {awaitingPayout && (
            <div className="mt-3 space-y-2">
              <p
                className="text-[11px]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Spark doesn't move money. Open PayPal to pay{" "}
                {reward ? `${reward} ` : ""}to {handle || "the consumer"}, then
                mark it paid.
              </p>
              <div className="flex flex-wrap gap-2 justify-end">
                {receipt.payoutLink ? (
                  <a
                    href={receipt.payoutLink}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl text-sm font-semibold"
                    style={limeButton}
                  >
                    Pay {reward || "$"} via PayPal ↗
                  </a>
                ) : (
                  <span
                    className="px-4 py-2 rounded-xl text-sm font-semibold opacity-65"
                    style={limeButton}
                    title="No payout link available"
                  >
                    Pay via PayPal
                  </span>
                )}
                <button
                  type="button"
                  onClick={onMarkPaid}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                  style={ghostButton}
                >
                  {busy ? (
                    "…"
                  ) : (
                    <>
                      <Check size={14} strokeWidth={2} aria-hidden />
                      <span>Mark paid</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {isPaid && (
            <p
              className="mono text-[11px] mt-3 inline-flex items-center gap-1.5"
              style={{ letterSpacing: "0.08em", color: "var(--spark-sky)" }}
            >
              <Check size={14} strokeWidth={2} aria-hidden />
              <span>
                Paid {reward ? `${reward} ` : ""}
                {receipt.paidAt ? `· ${formatDateTime(receipt.paidAt)}` : ""}
              </span>
            </p>
          )}

          {receipt.status === "rejected" && receipt.reviewNote && (
            <p
              className="text-[11px] mt-3"
              style={{ color: "var(--spark-orange)" }}
            >
              Reason: {receipt.reviewNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

const ReceiptSplitInspector: React.FC<{
  receipts: Receipt[];
  tab: TabKey;
  busy: boolean;
  busyId: string | null;
  ocrBusyId: string | null;
  modalOpen: boolean;
  onReview: (receipt: Receipt, status: "validated" | "rejected", note: string) => void;
  onMarkPaid: (receipt: Receipt) => void;
  onOcr: (receipt: Receipt) => void;
}> = ({
  receipts,
  tab,
  busy,
  busyId,
  ocrBusyId,
  modalOpen,
  onReview,
  onMarkPaid,
  onOcr,
}) => {
  const [selectedUuid, setSelectedUuid] = useState<string>(
    () => receipts[0]?.uuid ?? "",
  );
  const [zoomed, setZoomed] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const rejectInputRef = useRef<HTMLInputElement | null>(null);

  const activeIdx = useMemo(() => {
    const idx = receipts.findIndex((r) => r.uuid === selectedUuid);
    return idx >= 0 ? idx : 0;
  }, [receipts, selectedUuid]);

  const active = receipts[activeIdx] ?? null;

  useEffect(() => {
    if (!active) return;
    if (active.uuid !== selectedUuid) {
      setSelectedUuid(active.uuid);
    }
    setRejectOpen(false);
    setRejectNote("");
    setZoomed(false);
  }, [active?.uuid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (rejectOpen) {
      window.setTimeout(() => rejectInputRef.current?.focus(), 0);
    }
  }, [rejectOpen]);

  useEffect(() => {
    if (!active || modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const next = receipts[Math.min(receipts.length - 1, activeIdx + 1)];
        if (next) setSelectedUuid(next.uuid);
      } else if (key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const prev = receipts[Math.max(0, activeIdx - 1)];
        if (prev) setSelectedUuid(prev.uuid);
      } else if (key === "z") {
        e.preventDefault();
        setZoomed((z) => !z);
      } else if (key === "o") {
        e.preventDefault();
        if (ocrBusyId !== active.id) onOcr(active);
      } else if (key === "a" && active.status === "pending") {
        e.preventDefault();
        if (!busy) onReview(active, "validated", "");
      } else if (key === "r" && active.status === "pending") {
        e.preventDefault();
        setRejectOpen(true);
      } else if (
        key === "p" &&
        active.status === "validated" &&
        !active.paidAt
      ) {
        e.preventDefault();
        if (!busy) onMarkPaid(active);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    active,
    activeIdx,
    busy,
    modalOpen,
    ocrBusyId,
    onMarkPaid,
    onOcr,
    onReview,
    receipts,
  ]);

  if (!active) return null;

  const isRowBusy = busy && busyId === active.id;
  const isOcrBusy = ocrBusyId === active.id;
  const activeChip = statusChip(active.status);
  const activeBadge = precheckBadgeMeta(active.precheckStatus);

  const subStore = active.storeName ?? "";
  const ocrStoreVal = active.ocrStore ?? "";
  const subDate = active.purchaseDate ?? "";
  const ocrDateVal = active.ocrDate ?? "";
  const subAmount = active.amount ?? "";
  const ocrAmountVal = active.ocrAmount ?? "";

  const compareRows = [
    {
      label: "Store",
      submitted: subStore || "—",
      ocr: ocrStoreVal || "—",
      mismatch:
        Boolean(subStore && ocrStoreVal) &&
        !ocrStoreVal.toLowerCase().includes(subStore.toLowerCase().slice(0, 4)) &&
        !subStore.toLowerCase().includes(ocrStoreVal.toLowerCase().slice(0, 4)),
    },
    {
      label: "Date",
      submitted: subDate ? formatDate(subDate) : "—",
      ocr: ocrDateVal ? formatDate(ocrDateVal) : "—",
      mismatch:
        Boolean(subDate && ocrDateVal) &&
        subDate.slice(0, 10) !== ocrDateVal.slice(0, 10),
    },
    {
      label: "Amount",
      submitted: subAmount ? formatMoney(subAmount) : "—",
      ocr: ocrAmountVal ? formatMoney(ocrAmountVal) : "—",
      mismatch:
        Boolean(subAmount && ocrAmountVal) &&
        Math.abs(Number(subAmount) - Number(ocrAmountVal)) > 0.05,
    },
    {
      label: "Product",
      submitted: active.product || "—",
      ocr: active.matchedProduct || "—",
      mismatch: false,
    },
  ];

  return (
    <div
      data-testid="receipts-split-triage"
      className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 items-start"
    >
      {/* Left compact queue rail */}
      <div
        className="spark-card overflow-hidden divide-y max-h-[72vh] overflow-y-auto"
        style={{ borderColor: "var(--spark-border)" }}
        role="listbox"
        aria-label="Receipts queue"
      >
        {receipts.map((r, idx) => {
          const isSelected = r.uuid === active.uuid;
          const badge = precheckBadgeMeta(r.precheckStatus);
          return (
            <button
              key={r.uuid}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => setSelectedUuid(r.uuid)}
              className="w-full text-left px-3.5 py-3 transition cursor-pointer flex items-start justify-between gap-2.5 border-0"
              style={{
                background: isSelected
                  ? "rgba(var(--spark-accent-rgb), 0.12)"
                  : "transparent",
                borderLeft: isSelected
                  ? "3px solid var(--spark-lime)"
                  : "3px solid transparent",
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className="mono text-[10px]"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {idx + 1}. RC-{r.uuid.slice(-4).toUpperCase()}
                  </span>
                  {r.isFlagged && (
                    <span
                      className="text-[11px] px-1.5 py-0.5 rounded font-semibold leading-none"
                      style={{
                        background: "rgba(217, 119, 6, 0.16)",
                        color: "var(--spark-orange)",
                      }}
                    >
                      Flag
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold truncate mt-0.5">
                  {r.consumerName || r.consumerEmail || "Anonymous"}
                </p>
                <p
                  className="text-[11px] truncate"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {r.storeName || r.ocrStore || "Unknown store"}
                  {r.amount || r.ocrAmount
                    ? ` · ${formatMoney(r.amount || r.ocrAmount)}`
                    : ""}
                </p>
              </div>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                style={{ background: badge.color }}
                title={badge.label}
              />
            </button>
          );
        })}
      </div>

      {/* Right sticky keyboard inspector */}
      <div className="spark-card p-5 lg:sticky lg:top-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="mono text-[11px] font-semibold"
                style={{ color: "var(--spark-text-meta)" }}
              >
                RC-{active.uuid.slice(-4).toUpperCase()} ({activeIdx + 1}/
                {receipts.length})
              </span>
              <span className={activeChip.cls}>{activeChip.label}</span>
              <span
                className="mono inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px]"
                style={{
                  background: activeBadge.bg,
                  border: `1px solid ${activeBadge.border}`,
                  color: activeBadge.color,
                }}
              >
                {isOcrBusy ? (
                  <>
                    <Spinner /> Scanning…
                  </>
                ) : (
                  activeBadge.label
                )}
              </span>
            </div>
            <h3 className="text-base font-bold mt-1">
              {active.consumerName || "Anonymous shopper"}
            </h3>
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              {[active.consumerEmail, active.consumerPhone]
                .filter(Boolean)
                .join(" · ") || "No contact info"}
            </p>
          </div>
          <p
            className="hidden sm:block mono text-[10px]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            j/k move · z zoom · o OCR
            {tab === "pending" ? " · a validate · r reject" : ""}
            {tab === "awaiting" ? " · p mark paid" : ""}
          </p>
        </div>

        {active.isFlagged && active.flagReason && (
          <div
            className="rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2"
            style={{
              background: "rgba(217, 119, 6, 0.12)",
              border: "1px solid rgba(217, 119, 6, 0.35)",
              color: "var(--spark-orange)",
            }}
          >
            <AlertTriangle size={14} strokeWidth={2} className="shrink-0 mt-0.5" aria-hidden />
            <span>{active.flagReason}</span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
          {/* Zoomable receipt photo */}
          <div className="space-y-2">
            <div
              className="rounded-xl overflow-auto relative"
              style={{
                maxHeight: 420,
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {active.publicUrl ? (
                <RecapPhotoImg
                  displayUrl={active.publicUrl}
                  rawUrl={active.publicUrl}
                  width="full"
                  fit="contain"
                  alt="Receipt photo"
                  onClick={() => setZoomed((z) => !z)}
                  className={`block transition-transform duration-150 ${
                    zoomed
                      ? "w-[185%] max-w-none cursor-zoom-out"
                      : "w-full h-auto max-h-[410px] cursor-zoom-in"
                  }`}
                />
              ) : (
                <div className="h-56 grid place-items-center text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  No receipt image
                </div>
              )}
            </div>
            {active.publicUrl && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                  style={ghostButton}
                >
                  {zoomed ? "1× Fit photo (z)" : "2× Zoom photo (z)"}
                </button>
                <a
                  href={active.publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-xs"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Open original ↗
                </a>
              </div>
            )}
          </div>

          {/* Side-by-side Submitted vs OCR table + actions */}
          <div className="space-y-3.5">
            <div
              className="rounded-xl overflow-hidden"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr
                    style={{
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    <th className="text-left px-3 py-2 font-semibold">Field</th>
                    <th className="text-left px-3 py-2 font-semibold">Submitted</th>
                    <th className="text-left px-3 py-2 font-semibold">OCR Read</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
                  {compareRows.map((row) => (
                    <tr
                      key={row.label}
                      style={
                        row.mismatch
                          ? { background: "rgba(217, 119, 6, 0.1)" }
                          : undefined
                      }
                    >
                      <td
                        className="px-3 py-2 font-semibold"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {row.label}
                      </td>
                      <td className="px-3 py-2">{row.submitted}</td>
                      <td
                        className="px-3 py-2 font-medium"
                        style={
                          row.mismatch
                            ? { color: "var(--spark-orange)" }
                            : undefined
                        }
                      >
                        {row.ocr}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {active.precheckSummary && (
              <p className="text-xs" style={{ color: "var(--spark-text-secondary)" }}>
                {active.precheckSummary}
              </p>
            )}

            <div
              className="rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div>
                <span style={{ color: "var(--spark-text-meta)" }}>Payout: </span>
                <strong className="font-semibold">
                  {active.payoutHandle || "No handle"}
                </strong>
                {active.rewardAmount && (
                  <span className="ml-1.5 tab-num">
                    ({formatMoney(active.rewardAmount)})
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOcr(active)}
                disabled={isOcrBusy}
                className="mono text-[10px] font-semibold cursor-pointer bg-transparent border-0 p-0 disabled:opacity-50"
                style={{ color: "var(--spark-sky)" }}
              >
                {isOcrBusy ? "READING…" : active.ocrRanAt ? "RE-RUN OCR (o)" : "RUN OCR (o)"}
              </button>
            </div>

            {active.status === "pending" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRowBusy}
                    onClick={() => onReview(active, "validated", "")}
                    className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45 inline-flex items-center gap-1.5"
                    style={limeButton}
                  >
                    {isRowBusy ? (
                      "Saving…"
                    ) : (
                      <>
                        <Check size={14} strokeWidth={2} aria-hidden />
                        <span>Validate (a)</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isRowBusy}
                    onClick={() => setRejectOpen((v) => !v)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45"
                    style={ghostButton}
                  >
                    ✕ Reject (r)
                  </button>
                </div>

                {rejectOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onReview(active, "rejected", rejectNote);
                    }}
                    className="flex flex-wrap items-center gap-2 pt-1"
                  >
                    <input
                      ref={rejectInputRef}
                      type="text"
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          setRejectOpen(false);
                        }
                      }}
                      placeholder="Rejection reason (shown to shopper)…"
                      className="flex-1 min-w-[200px] rounded-xl px-3 py-2 text-xs"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                    <button
                      type="submit"
                      disabled={isRowBusy}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      style={{
                        background: "rgba(217, 119, 6, 0.16)",
                        border: "1px solid rgba(217, 119, 6, 0.4)",
                        color: "var(--spark-orange)",
                      }}
                    >
                      Confirm reject
                    </button>
                  </form>
                )}
              </div>
            )}

            {active.status === "validated" && !active.paidAt && (
              <div className="flex flex-wrap items-center gap-2">
                {active.payoutLink && (
                  <a
                    href={active.payoutLink}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold no-underline"
                    style={ghostButton}
                  >
                    Open PayPal.Me ↗
                  </a>
                )}
                <button
                  type="button"
                  disabled={isRowBusy}
                  onClick={() => onMarkPaid(active)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45 inline-flex items-center gap-1.5"
                  style={limeButton}
                >
                  {isRowBusy ? (
                    "Saving…"
                  ) : (
                    <>
                      <Check size={14} strokeWidth={2} aria-hidden />
                      <span>Mark paid (p)</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {active.reviewNote && active.status !== "pending" && (
              <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Review note: {active.reviewNote}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Submissions queue (suspends on the receipts query) ────────────────
const SubmissionsQueue: React.FC<{
  campaignId: string;
  tab: TabKey;
  refreshKey: number;
  onQueueChanged?: () => void;
}> = ({ campaignId, tab, refreshKey, onQueueChanged }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const { status, paid } = tabFilters(tab);

  const data = useLazyLoadQuery<ReceiptsQueryType>(
    ReceiptsQuery,
    {
      first: FETCH_ALL,
      filters: { campaignId, status, paid },
    },
    { fetchPolicy: "store-and-network", fetchKey: refreshKey },
  );

  const [reviewCommit, reviewing] = useMutation<ReviewReceiptMutationType>(
    ReviewReceiptMutation,
  );
  const [paidCommit, payingMut] = useMutation<MarkReceiptPaidMutationType>(
    MarkReceiptPaidMutation,
  );
  const [ocrCommit] = useMutation<RunReceiptOcrMutationType>(
    RunReceiptOcrMutation,
  );
  const [bulkApproveCommit, bulkApproving] = useMutation<BulkApproveCleanType>(
    BulkApproveCleanReceiptsMutation,
  );
  const [bulkPayCommit, bulkPaying] = useMutation<BulkMarkPaidType>(
    BulkMarkReceiptsPaidMutation,
  );
  const [exportMassPayCommit, exportingMassPay] =
    useMutation<ExportMassPayType>(ExportReceiptsPaypalMassPayCsvMutation);

  // Local overrides keyed by receipt id so a row reflects its new state
  // after a review / payout / OCR run without waiting on a refetch.
  const [overrides, setOverrides] = useState<Record<string, ReceiptOverride>>(
    {},
  );
  // Which row id is mid review/payout, so only that card shows a busy state.
  const [busyId, setBusyId] = useState<string | null>(null);
  // OCR runs independently of review/payout, so it has its own busy id.
  const [ocrBusyId, setOcrBusyId] = useState<string | null>(null);
  const [triageFilter, setTriageFilter] = useState<PendingTriageFilter>("all");
  const [viewMode, setViewMode] = useState<"split" | "grid" | "table">("split");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<
    "newest" | "highest_rebate" | "store" | "status"
  >("newest");
  const [tableSortKey, setTableSortKey] = useState<
    "submitted" | "shopper" | "store" | "rebate" | "ocr" | "status"
  >("submitted");
  const [tableSortDir, setTableSortDir] = useState<"asc" | "desc">("desc");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [bulkPayConfirmOpen, setBulkPayConfirmOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const autoOcrAttemptedRef = useRef<Set<string>>(new Set());
  const autoOcrHaltedRef = useRef(false);

  useEffect(() => {
    const onSlash = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onSlash);
    return () => window.removeEventListener("keydown", onSlash);
  }, []);

  const receipts: Receipt[] = useMemo(() => {
    return (
      data?.receipts?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
        ?.map((n) => {
          const ov = overrides[String(n.id)] ?? {};
          const reviewedByName =
            [n.reviewedBy?.firstName, n.reviewedBy?.lastName]
              .filter(Boolean)
              .join(" ")
              .trim() ||
            n.reviewedBy?.email ||
            null;
          const isFlagged = ov.isFlagged ?? n.isFlagged ?? false;
          const ocrRanAt = ov.ocrRanAt ?? n.ocrRanAt ?? null;
          const precheckStatus =
            ov.precheckStatus ??
            normalizePrecheckStatus(n.precheckStatus, isFlagged, ocrRanAt);
          return {
            id: String(n.id),
            uuid: String(n.uuid),
            status: ov.status ?? n.status,
            submittedAt: n.submittedAt ?? null,
            consumerName: n.consumerName ?? null,
            consumerEmail: n.consumerEmail ?? null,
            consumerPhone: n.consumerPhone ?? null,
            storeName: n.storeName ?? null,
            purchaseDate: n.purchaseDate ?? null,
            amount: n.amount ?? null,
            product: n.product ?? null,
            reviewNote: ov.reviewNote ?? n.reviewNote ?? null,
            reviewedAt: n.reviewedAt ?? null,
            publicUrl: n.publicUrl ?? null,
            reviewedByName,
            payoutHandle: n.payoutHandle ?? null,
            rewardAmount: ov.rewardAmount ?? n.rewardAmount ?? null,
            paidAt: ov.paidAt ?? n.paidAt ?? null,
            payoutLink: ov.payoutLink ?? n.payoutLink ?? null,
            isFlagged,
            flagReason: ov.flagReason ?? n.flagReason ?? null,
            ocrStore: ov.ocrStore ?? n.ocrStore ?? null,
            ocrAmount: ov.ocrAmount ?? n.ocrAmount ?? null,
            ocrDate: ov.ocrDate ?? n.ocrDate ?? null,
            ocrText: ov.ocrText ?? n.ocrText ?? null,
            ocrRanAt,
            precheckStatus,
            precheckSummary: ov.precheckSummary ?? n.precheckSummary ?? "",
            matchedProduct: ov.matchedProduct ?? n.matchedProduct ?? null,
          } satisfies Receipt;
        }) ?? []
    );
  }, [data, overrides]);

  // Hide rows whose local override moved them out of this tab (e.g. a
  // validated receipt should leave the Pending tab immediately).
  const visible = useMemo(
    () => receipts.filter((r) => matchesTab(r, tab)),
    [receipts, tab],
  );

  const precheckCounts = useMemo(
    () => summarizePendingPrechecks(visible),
    [visible],
  );

  const displayed = useMemo(() => {
    const prechecked =
      tab === "pending"
        ? filterPendingByPrecheck(visible, triageFilter)
        : visible;
    const q = searchQuery.trim().toLowerCase();
    const searched = q
      ? prechecked.filter((r) =>
          [
            r.consumerName ?? "",
            r.consumerEmail ?? "",
            r.consumerPhone ?? "",
            r.payoutHandle ?? "",
            r.storeName ?? "",
            r.ocrStore ?? "",
            r.product ?? "",
            r.matchedProduct ?? "",
            r.uuid,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : prechecked;
    if (viewMode === "table") {
      const dir = tableSortDir === "asc" ? 1 : -1;
      return [...searched].sort((a, b) => {
        let cmp = 0;
        if (tableSortKey === "submitted") {
          cmp = (a.submittedAt ?? "").localeCompare(b.submittedAt ?? "");
        } else if (tableSortKey === "shopper") {
          cmp = (a.consumerName ?? a.consumerEmail ?? "").localeCompare(
            b.consumerName ?? b.consumerEmail ?? "",
          );
        } else if (tableSortKey === "store") {
          cmp = (a.storeName ?? a.ocrStore ?? "").localeCompare(
            b.storeName ?? b.ocrStore ?? "",
          );
        } else if (tableSortKey === "rebate") {
          cmp =
            (parseMoney(a.rewardAmount) ?? 0) -
            (parseMoney(b.rewardAmount) ?? 0);
        } else if (tableSortKey === "ocr") {
          cmp = a.precheckStatus.localeCompare(b.precheckStatus);
        } else {
          cmp = a.status.localeCompare(b.status);
        }
        return cmp !== 0
          ? cmp * dir
          : (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "");
      });
    }
    return [...searched].sort((a, b) => {
      if (sortBy === "highest_rebate") {
        const diff =
          (parseMoney(b.rewardAmount) ?? 0) - (parseMoney(a.rewardAmount) ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === "store") {
        const cmp = (a.storeName ?? a.ocrStore ?? "").localeCompare(
          b.storeName ?? b.ocrStore ?? "",
        );
        if (cmp !== 0) return cmp;
      } else if (sortBy === "status") {
        const cmp = a.status.localeCompare(b.status);
        if (cmp !== 0) return cmp;
      }
      return (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "");
    });
  }, [
    tab,
    visible,
    triageFilter,
    searchQuery,
    sortBy,
    viewMode,
    tableSortKey,
    tableSortDir,
  ]);

  const toggleTableSort = (
    key: "submitted" | "shopper" | "store" | "rebate" | "ocr" | "status",
  ) => {
    if (tableSortKey === key) {
      setTableSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setTableSortKey(key);
      setTableSortDir(
        key === "shopper" || key === "store" || key === "status"
          ? "asc"
          : "desc",
      );
    }
  };

  const displayedFinancialTotals = useMemo(() => {
    let rebateSum = 0;
    let receiptSpendSum = 0;
    let flaggedCount = 0;
    for (const r of displayed) {
      rebateSum += parseMoney(r.rewardAmount) ?? 0;
      receiptSpendSum += parseMoney(r.amount ?? r.ocrAmount) ?? 0;
      if (r.isFlagged) flaggedCount += 1;
    }
    return {
      count: displayed.length,
      rebateSum,
      receiptSpendSum,
      flaggedCount,
    };
  }, [displayed]);

  const exportReceiptsLedgerCsv = () => {
    const headers = [
      "Submitted",
      "Shopper",
      "Email",
      "Payout Handle",
      "Store",
      "OCR Store",
      "Purchase Date",
      "Receipt Amount",
      "Rebate Amount",
      "Precheck",
      "Flagged",
      "Status",
      "Paid At",
      "Review Note",
    ];
    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...displayed.map((r) =>
        [
          r.submittedAt ?? "",
          r.consumerName ?? "",
          r.consumerEmail ?? "",
          r.payoutHandle ?? "",
          r.storeName ?? "",
          r.ocrStore ?? "",
          r.purchaseDate ?? r.ocrDate ?? "",
          r.amount ?? r.ocrAmount ?? "",
          r.rewardAmount ?? "",
          r.precheckStatus,
          r.isFlagged ? "Yes" : "No",
          r.paidAt ? "paid" : r.status,
          r.paidAt ?? "",
          r.reviewNote ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];
    downloadCsvFile(
      `spark-rebate-receipts-${tab}.csv`,
      `\uFEFF${lines.join("\n")}\n`,
    );
  };

  const readyToValidate = useMemo(
    () =>
      visible.filter(
        (r) =>
          r.status === "pending" &&
          !r.isFlagged &&
          r.precheckStatus === "matched",
      ),
    [visible],
  );

  const review = (
    receipt: Receipt,
    status: "validated" | "rejected",
    note: string,
  ) => {
    if (busyId) return;
    setBusyId(receipt.id);
    reviewCommit({
      variables: {
        input: { id: receipt.id, status, note: note.trim() || null },
      },
      onCompleted: (res) => {
        setBusyId(null);
        const payload = res.reviewReceipt;
        if (payload?.success) {
          showAlert(
            payload.message ||
              `Receipt ${status === "validated" ? "validated" : "rejected"}.`,
            "success",
          );
          setOverrides((prev) => ({
            ...prev,
            [receipt.id]: {
              ...prev[receipt.id],
              status: payload.receipt?.status ?? status,
              reviewNote: payload.receipt?.reviewNote ?? (note.trim() || null),
            },
          }));
          onQueueChanged?.();
        } else {
          showAlert(payload?.message ?? "Receipt review failed.", "error");
        }
      },
      onError: (err) => {
        setBusyId(null);
        showAlert(`Receipt review failed: ${err.message}`, "error");
      },
    });
  };

  const markPaid = (receipt: Receipt) => {
    if (busyId) return;
    setBusyId(receipt.id);
    paidCommit({
      variables: {
        input: {
          id: receipt.id,
          payoutHandle: receipt.payoutHandle?.trim() || null,
        },
      },
      onCompleted: (res) => {
        setBusyId(null);
        const payload = res.markReceiptPaid;
        if (payload?.success) {
          showAlert(payload.message || "Marked paid.", "success");
          setOverrides((prev) => ({
            ...prev,
            [receipt.id]: {
              ...prev[receipt.id],
              status: payload.receipt?.status ?? receipt.status,
              paidAt:
                payload.receipt?.paidAt ?? new Date().toISOString(),
              payoutLink: payload.receipt?.payoutLink ?? receipt.payoutLink,
              rewardAmount:
                payload.receipt?.rewardAmount ?? receipt.rewardAmount,
            },
          }));
          onQueueChanged?.();
        } else {
          showAlert(payload?.message ?? "Couldn't mark it paid.", "error");
        }
      },
      onError: (err) => {
        setBusyId(null);
        showAlert(`Mark paid failed: ${err.message}`, "error");
      },
    });
  };

  // Admin-triggered or silent background OCR for unscanned pending receipts.
  // Independent of review/payout so it never blocks them, and degrades safely
  // when Vision is unavailable.
  const runOcr = useCallback(
    (receipt: Receipt, opts?: { silent?: boolean }) => {
      if (ocrBusyId) return;
      setOcrBusyId(receipt.id);
      ocrCommit({
        variables: { input: { id: receipt.id } },
        onCompleted: (res) => {
          setOcrBusyId(null);
          const payload = res.runReceiptOcr;
          if (payload?.success) {
            if (!opts?.silent) {
              showAlert(payload.message || "Receipt read.", "success");
            }
            const nextFlagged =
              payload.receipt?.isFlagged ?? receipt.isFlagged;
            const nextRanAt =
              payload.receipt?.ocrRanAt ?? new Date().toISOString();
            setOverrides((prev) => ({
              ...prev,
              [receipt.id]: {
                ...prev[receipt.id],
                isFlagged: nextFlagged,
                flagReason:
                  payload.receipt?.flagReason ??
                  prev[receipt.id]?.flagReason ??
                  receipt.flagReason,
                ocrStore:
                  payload.receipt?.ocrStore ?? prev[receipt.id]?.ocrStore,
                ocrAmount:
                  payload.receipt?.ocrAmount ?? prev[receipt.id]?.ocrAmount,
                ocrDate: payload.receipt?.ocrDate ?? prev[receipt.id]?.ocrDate,
                ocrText: payload.receipt?.ocrText ?? prev[receipt.id]?.ocrText,
                ocrRanAt: nextRanAt,
                precheckStatus: normalizePrecheckStatus(
                  payload.receipt?.precheckStatus,
                  nextFlagged,
                  nextRanAt,
                ),
                precheckSummary:
                  payload.receipt?.precheckSummary ??
                  prev[receipt.id]?.precheckSummary ??
                  "",
                matchedProduct:
                  payload.receipt?.matchedProduct ??
                  prev[receipt.id]?.matchedProduct ??
                  null,
              },
            }));
          } else {
            if (opts?.silent) {
              autoOcrHaltedRef.current = true;
            } else {
              showAlert(
                payload?.message ?? "OCR is unavailable right now.",
                "error",
              );
            }
          }
        },
        onError: (err) => {
          setOcrBusyId(null);
          if (opts?.silent) {
            autoOcrHaltedRef.current = true;
          } else {
            showAlert(`OCR failed: ${err.message}`, "error");
          }
        },
      });
    },
    [ocrBusyId, ocrCommit, showAlert],
  );

  // Automatically pre-check any legacy pending receipts that arrived without
  // OCR (one at a time, halting silently if Vision reports unavailable).
  useEffect(() => {
    if (tab !== "pending" || ocrBusyId || autoOcrHaltedRef.current) return;
    const candidateIds = pickAutoOcrCandidateIds(
      visible,
      autoOcrAttemptedRef.current,
    );
    if (candidateIds.length === 0) return;
    const nextReceipt = visible.find((r) => r.id === candidateIds[0]);
    if (!nextReceipt) return;
    autoOcrAttemptedRef.current.add(nextReceipt.id);
    runOcr(nextReceipt, { silent: true });
  }, [tab, ocrBusyId, visible, runOcr]);

  const batchValidatePreMatched = () => {
    if (batchBusy || bulkApproving || readyToValidate.length === 0) return;
    setBatchBusy(true);
    const targetIds = readyToValidate.map((r) => r.id);
    bulkApproveCommit({
      variables: {
        input: {
          campaignId,
          receiptIds: targetIds,
          limit: Math.max(100, targetIds.length),
        },
      },
      onCompleted: (res) => {
        setBatchBusy(false);
        setBatchConfirmOpen(false);
        const payload = res.bulkApproveCleanReceipts;
        if (payload?.success && payload.approvedCount > 0) {
          setOverrides((prev) => {
            const next = { ...prev };
            for (const id of targetIds) {
              next[id] = {
                ...next[id],
                status: "validated",
                reviewNote: next[id]?.reviewNote ?? "Auto-OCR pre-check matched",
              };
            }
            return next;
          });
          showAlert(
            payload.message ||
              `Validated ${payload.approvedCount} pre-matched receipt${payload.approvedCount === 1 ? "" : "s"}.`,
            "success",
          );
          onQueueChanged?.();
        } else {
          showAlert(
            payload?.message || "No receipts could be validated.",
            "warning",
          );
        }
      },
      onError: (err) => {
        setBatchBusy(false);
        setBatchConfirmOpen(false);
        showAlert(`Batch validate failed: ${err.message}`, "error");
      },
    });
  };

  const awaitingTotal = useMemo(() => {
    if (tab !== "awaiting") return 0;
    return visible.reduce((sum, r) => sum + (parseMoney(r.rewardAmount) ?? 0), 0);
  }, [tab, visible]);

  const exportMassPayCsv = () => {
    if (exportingMassPay || visible.length === 0) return;
    exportMassPayCommit({
      variables: {
        input: {
          campaignId,
          receiptIds: visible.map((r) => r.id),
        },
      },
      onCompleted: (res) => {
        const payload = res.exportReceiptsPaypalMassPayCsv;
        if (payload?.success && payload.csvText) {
          const blob = new Blob([payload.csvText], {
            type: "text/csv;charset=utf-8",
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = payload.filename || "paypal-mass-pay.csv";
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          showAlert(
            payload.message ||
              `Exported ${payload.rowCount} payouts ($${payload.totalAmount.toFixed(2)}) for PayPal Mass Pay.`,
            "success",
          );
        } else {
          showAlert(
            payload?.message || "No eligible PayPal payouts to export.",
            "warning",
          );
        }
      },
      onError: (err) => {
        showAlert(`Mass Pay CSV export failed: ${err.message}`, "error");
      },
    });
  };

  const bulkMarkAwaitingPaid = () => {
    if (bulkPaying || visible.length === 0) return;
    const targetIds = visible.map((r) => r.id);
    bulkPayCommit({
      variables: {
        input: {
          campaignId,
          receiptIds: targetIds,
        },
      },
      onCompleted: (res) => {
        setBulkPayConfirmOpen(false);
        const payload = res.bulkMarkReceiptsPaid;
        if (payload?.success && payload.paidCount > 0) {
          const nowIso = new Date().toISOString();
          setOverrides((prev) => {
            const next = { ...prev };
            for (const id of targetIds) {
              next[id] = {
                ...next[id],
                status: "validated",
                paidAt: nowIso,
              };
            }
            return next;
          });
          showAlert(
            payload.message ||
              `Marked ${payload.paidCount} receipt${payload.paidCount === 1 ? "" : "s"} paid ($${payload.totalAmount.toFixed(2)}) and notified shoppers.`,
            "success",
          );
          onQueueChanged?.();
        } else {
          showAlert(
            payload?.message || "No awaiting receipts were marked paid.",
            "warning",
          );
        }
      },
      onError: (err) => {
        setBulkPayConfirmOpen(false);
        showAlert(`Bulk payout failed: ${err.message}`, "error");
      },
    });
  };

  if (visible.length === 0) {
    return (
      <SparkEmptyState
        illustration="receipts"
        title={`Nothing in ${TABS.find((t) => t.key === tab)?.label.toLowerCase()} right now.`}
      />
    );
  }

  const busy =
    reviewing || payingMut || batchBusy || bulkApproving || bulkPaying;

  const triageOptions: Array<{
    key: PendingTriageFilter;
    label: string;
    icon?: "check" | "warn";
    count: number;
  }> = [
    { key: "all", label: "All pending", count: precheckCounts.all },
    {
      key: "matched",
      label: "Ready to validate",
      icon: "check",
      count: precheckCounts.matched,
    },
    {
      key: "flagged",
      label: "Duplicate / Wrong item",
      icon: "warn",
      count: precheckCounts.flagged,
    },
    {
      key: "needs_review",
      label: "Needs manual check",
      count: precheckCounts.needsReview,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {tab === "pending" ? (
          <div
            className="pill-group flex-wrap"
            role="group"
            aria-label="Filter pending receipts"
          >
            {triageOptions.map((opt) => {
              const active = triageFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTriageFilter(opt.key)}
                  className={`pill-btn text-xs cursor-pointer inline-flex items-center gap-1.5 ${active ? "on" : ""}`}
                >
                  {opt.icon === "check" ? (
                    <Check size={14} strokeWidth={2} aria-hidden />
                  ) : opt.icon === "warn" ? (
                    <AlertTriangle size={14} strokeWidth={2} aria-hidden />
                  ) : null}
                  <span>{opt.label}</span>
                  <span className="tab-num">({opt.count})</span>
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            {displayed.length} receipt{displayed.length === 1 ? "" : "s"}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search shopper, store, code… ( / )"
            aria-label="Search rebate receipts"
            className="rounded-xl px-3 py-1.5 text-xs min-w-[200px]"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          {viewMode !== "table" ? (
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | "newest"
                    | "highest_rebate"
                    | "store"
                    | "status",
                )
              }
              aria-label="Sort rebate receipts"
              className="rounded-xl px-2.5 py-1.5 text-xs cursor-pointer"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <option value="newest">Sort: Newest</option>
              <option value="highest_rebate">Sort: Highest Rebate</option>
              <option value="store">Sort: Store A–Z</option>
              <option value="status">Sort: Status</option>
            </select>
          ) : null}
          <button
            type="button"
            onClick={exportReceiptsLedgerCsv}
            disabled={displayed.length === 0}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            style={ghostButton}
          >
            <Download size={12} />
            Export CSV
          </button>
          {tab === "pending" && readyToValidate.length >= 1 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setBatchConfirmOpen(true)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"
              style={limeButton}
            >
              <Check size={14} strokeWidth={2} aria-hidden />
              <span>Validate {readyToValidate.length} pre-matched</span>
            </button>
          )}
          <div
            data-testid="receipts-view-toggle"
            className="pill-group"
            role="group"
            aria-label="Receipt queue view mode"
          >
            {(
              [
                { id: "split", label: "Split Triage" },
                { id: "grid", label: "Grid" },
                { id: "table", label: "Table" },
              ] as const
            ).map((opt) => {
              const active = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setViewMode(opt.id)}
                  className={`pill-btn text-xs inline-flex items-center gap-1 cursor-pointer ${active ? "on" : ""}`}
                >
                  {opt.id === "table" ? <Table2 size={14} strokeWidth={1.85} aria-hidden /> : null}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {tab === "awaiting" && visible.length > 0 && (
        <div
          className="spark-card p-3.5 flex flex-wrap items-center justify-between gap-3"
          aria-label="Batch payout actions"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold">
              {visible.length} validated receipt{visible.length === 1 ? "" : "s"} awaiting payout
              {awaitingTotal > 0 ? ` · $${awaitingTotal.toFixed(2)} total` : ""}
            </p>
            <p className="text-[11px] mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
              Export a PayPal Mass Pay CSV to pay shoppers in one batch, then mark all paid to send confirmation alerts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exportingMassPay || busy}
              onClick={exportMassPayCsv}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"
              style={ghostButton}
            >
              <Download size={14} strokeWidth={1.85} aria-hidden />
              <span>{exportingMassPay ? "Exporting…" : "Export PayPal Mass Pay CSV"}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkPayConfirmOpen(true)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"
              style={limeButton}
            >
              <Check size={14} strokeWidth={2} aria-hidden />
              <span>Mark {visible.length} paid</span>
            </button>
          </div>
        </div>
      )}

      {displayed.length === 0 ? (
        <SparkEmptyState
          illustration="receipts"
          title="No receipts match your current filter."
        />
      ) : viewMode === "split" ? (
        <ReceiptSplitInspector
          receipts={displayed}
          tab={tab}
          busy={busy}
          busyId={busyId}
          ocrBusyId={ocrBusyId}
          modalOpen={batchConfirmOpen || bulkPayConfirmOpen}
          onReview={review}
          onMarkPaid={markPaid}
          onOcr={(r) => runOcr(r)}
        />
      ) : viewMode === "table" ? (
        <div className="spark-card overflow-hidden">
          <div className="overflow-x-auto max-h-[65vh]">
            <table className="w-full text-xs border-collapse">
              <thead
                className="sticky top-0 z-10"
                style={{
                  background: "var(--spark-surface-2)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <tr style={{ color: "var(--spark-text-meta)" }}>
                  {(
                    [
                      ["submitted", "Submitted", "left"],
                      ["shopper", "Shopper", "left"],
                      ["store", "Store", "left"],
                      ["rebate", "Rebate $", "right"],
                      ["ocr", "OCR / Match", "left"],
                      ["status", "Status", "left"],
                    ] as const
                  ).map(([colKey, lbl, align]) => (
                    <th
                      key={colKey}
                      aria-sort={
                        tableSortKey === colKey
                          ? tableSortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                        align === "right" ? "text-right" : "text-left"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleTableSort(colKey)}
                        className={`inline-flex items-center gap-1 cursor-pointer ${
                          align === "right" ? "ml-auto" : ""
                        }`}
                      >
                        {lbl} <ArrowUpDown size={10} />
                      </button>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((r) => {
                  const chip = statusChip(r.paidAt ? "paid" : r.status);
                  const pre = precheckBadgeMeta(r.precheckStatus);
                  const rowBusy = busy && busyId === r.id;
                  return (
                    <tr
                      key={r.uuid}
                      style={{ borderBottom: "1px solid var(--spark-border)" }}
                    >
                      <td className="py-2.5 px-3 mono tab-num whitespace-nowrap">
                        {r.submittedAt ? r.submittedAt.slice(0, 10) : "—"}
                      </td>
                      <td className="py-2.5 px-3 min-w-[160px]">
                        <div className="font-semibold">
                          {r.consumerName || r.consumerEmail || "Shopper"}
                        </div>
                        {r.payoutHandle ? (
                          <div
                            className="mono text-[11px] truncate max-w-[200px]"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {r.payoutHandle}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium">
                          {r.storeName || r.ocrStore || "—"}
                        </div>
                        {r.matchedProduct || r.product ? (
                          <div
                            className="text-[11px]"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {r.matchedProduct || r.product}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 text-right mono font-semibold tab-num whitespace-nowrap">
                        {formatMoney(r.rewardAmount) || "—"}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="text-[11px] font-medium">
                          {pre.label}
                        </span>
                        {r.isFlagged ? (
                          <span
                            className="ml-1.5 text-[10px] font-semibold"
                            style={{ color: "var(--spark-orange)" }}
                          >
                            Flagged
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={chip.cls}>
                          {r.paidAt ? "PAID" : chip.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {r.status === "pending" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => review(r, "validated", "")}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                              style={limeButton}
                            >
                              Validate
                            </button>
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => review(r, "rejected", "")}
                              className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-40"
                              style={ghostButton}
                            >
                              Reject
                            </button>
                          </div>
                        ) : r.status === "validated" && !r.paidAt ? (
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => markPaid(r)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                            style={limeButton}
                          >
                            Mark paid
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setViewMode("split")}
                            className="text-[11px] underline cursor-pointer"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            Inspect
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot
                className="sticky bottom-0"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "1px solid var(--spark-border)",
                }}
              >
                <tr className="font-semibold">
                  <td colSpan={3} className="py-2 px-3">
                    {displayedFinancialTotals.count}{" "}
                    {displayedFinancialTotals.count === 1 ? "receipt" : "receipts"}{" "}
                    shown
                    {displayedFinancialTotals.flaggedCount > 0
                      ? ` · ${displayedFinancialTotals.flaggedCount} flagged`
                      : ""}
                  </td>
                  <td className="py-2 px-3 text-right mono tab-num">
                    ${displayedFinancialTotals.rebateSum.toFixed(2)}
                  </td>
                  <td
                    colSpan={3}
                    className="py-2 px-3 text-right mono tab-num text-[11px]"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Receipt spend: ${displayedFinancialTotals.receiptSpendSum.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {displayed.map((r) => (
            <ReceiptCard
              key={r.uuid}
              receipt={r}
              busy={busy && busyId === r.id}
              ocrBusy={ocrBusyId === r.id}
              onReview={(status, note) => review(r, status, note)}
              onMarkPaid={() => markPaid(r)}
              onOcr={() => runOcr(r)}
            />
          ))}
        </div>
      )}

      {batchConfirmOpen && (
        <Suspense fallback={null}>
        <ConfirmDialog
          title={`Validate ${readyToValidate.length} pre-matched receipts?`}
          kicker="Batch validate"
          confirmLabel={`Validate ${readyToValidate.length} receipts`}
          busy={batchBusy}
          body={
            <>
              All {readyToValidate.length} receipts passed automatic OCR
              pre-check (matched brand/SKU, total, and date) with zero
              duplicate flags. They will move to{" "}
              <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                Awaiting payout
              </span>
              .
            </>
          }
          onConfirm={() => batchValidatePreMatched()}
          onCancel={() => {
            if (batchBusy || bulkApproving) return;
            setBatchConfirmOpen(false);
          }}
        />
        </Suspense>
      )}

      {bulkPayConfirmOpen && (
        <Suspense fallback={null}>
        <ConfirmDialog
          title={`Mark ${visible.length} receipt${visible.length === 1 ? "" : "s"} paid?`}
          kicker="Batch payout"
          confirmLabel={`Mark ${visible.length} paid`}
          busy={bulkPaying}
          body={
            <>
              All {visible.length} validated receipt{visible.length === 1 ? "" : "s"}
              {awaitingTotal > 0 ? ` ($${awaitingTotal.toFixed(2)} total)` : ""} will
              move to{" "}
              <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                Paid
              </span>{" "}
              and shoppers with an email or phone number will receive an automatic payout confirmation.
            </>
          }
          onConfirm={() => bulkMarkAwaitingPaid()}
          onCancel={() => {
            if (bulkPaying) return;
            setBulkPayConfirmOpen(false);
          }}
        />
        </Suspense>
      )}
    </div>
  );
};

// Does a receipt belong in the given tab (after local overrides)?
const matchesTab = (r: Receipt, tab: TabKey): boolean => {
  const paid = Boolean(r.paidAt);
  switch (tab) {
    case "pending":
      return r.status === "pending" && !paid;
    case "awaiting":
      return r.status === "validated" && !paid;
    case "paid":
      return paid;
    case "rejected":
      return r.status === "rejected" && !paid;
  }
};

type RebateProgramRollup = {
  totalCampaigns: number;
  activeCampaigns: number;
  pausedCampaigns: number;
  totalPending: number;
  awaitingPayoutUsd: number;
  totalPaidUsd: number;
  remainingBudgetUsd: number;
  cappedCampaigns: number;
};

// ─── Campaign list (suspends on the campaigns query) ───────────────────
const CampaignList: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  selectedId: string | null;
  statusFilter: "all" | "active" | "paused";
  onSelect: (c: Campaign) => void;
  onEdit: (c: Campaign) => void;
  onChanged: () => void;
  onMeta: (m: {
    total: number;
    selected: Campaign | null;
    rollup: RebateProgramRollup;
    campaigns: readonly Campaign[];
  }) => void;
}> = ({
  tenantId,
  refreshKey,
  selectedId,
  statusFilter,
  onSelect,
  onEdit,
  onChanged,
  onMeta,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const data = useLazyLoadQuery<ReceiptCampaignsQueryType>(
    ReceiptCampaignsQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-and-network", fetchKey: refreshKey },
  );
  const campaigns = useMemo(
    () => data?.receiptCampaigns ?? [],
    [data],
  );

  const rollup: RebateProgramRollup = useMemo(() => {
    let activeCampaigns = 0;
    let pausedCampaigns = 0;
    let totalPending = 0;
    let awaitingPayoutUsd = 0;
    let totalPaidUsd = 0;
    let remainingBudgetUsd = 0;
    let cappedCampaigns = 0;
    for (const c of campaigns) {
      if (c.isActive) activeCampaigns += 1;
      else pausedCampaigns += 1;
      totalPending += c.pendingCount ?? 0;
      const paid = parseMoney(c.totalPaid) ?? 0;
      const committed = parseMoney(c.totalCommitted) ?? 0;
      const fallbackAwaiting =
        Math.max(0, (c.validatedCount ?? 0) - (c.paidCount ?? 0)) *
        (parseMoney(c.rewardAmount) ?? 0);
      totalPaidUsd += paid;
      awaitingPayoutUsd +=
        committed > paid ? committed - paid : fallbackAwaiting;
      const rem = parseMoney(c.budgetRemaining);
      if (rem !== null) {
        remainingBudgetUsd += Math.max(0, rem);
        cappedCampaigns += 1;
      }
    }
    return {
      totalCampaigns: campaigns.length,
      activeCampaigns,
      pausedCampaigns,
      totalPending,
      awaitingPayoutUsd,
      totalPaidUsd,
      remainingBudgetUsd,
      cappedCampaigns,
    };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    if (statusFilter === "active") return campaigns.filter((c) => c.isActive);
    if (statusFilter === "paused") return campaigns.filter((c) => !c.isActive);
    return campaigns;
  }, [campaigns, statusFilter]);

  const [updateCommit] = useMutation<UpdateReceiptCampaignMutationType>(
    UpdateReceiptCampaignMutation,
  );
  const [deleteCommit] = useMutation<DeleteReceiptCampaignMutationType>(
    DeleteReceiptCampaignMutation,
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);
  // Campaign awaiting an explicit delete confirmation, and the id mid-delete.
  const [pendingDelete, setPendingDelete] = useState<Campaign | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Publish total + rollup + the resolved selected campaign up to the header.
  useEffect(() => {
    const selected =
      campaigns.find((c) => c.id === selectedId) ?? null;
    onMeta({ total: campaigns.length, selected, rollup, campaigns });
  }, [campaigns, selectedId, rollup, onMeta]);

  const toggleActive = (campaign: Campaign, next: boolean) => {
    if (togglingId) return;
    setTogglingId(campaign.id);
    updateCommit({
      variables: { input: { id: campaign.id, isActive: next } },
      onCompleted: (res) => {
        setTogglingId(null);
        const payload = res.updateReceiptCampaign;
        if (payload?.success) {
          showAlert(
            next ? "Campaign activated." : "Campaign paused.",
            "success",
          );
          onChanged();
        } else {
          showAlert(payload?.message ?? "Couldn't update the campaign.", "error");
        }
      },
      onError: (err) => {
        setTogglingId(null);
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  // Runs after the user confirms in the dialog. The backend decides whether
  // to hard-delete (empty) or soft-archive (has receipts); we just surface
  // its message and refetch.
  const confirmDelete = (campaign: Campaign) => {
    if (deletingId) return;
    setDeletingId(campaign.id);
    deleteCommit({
      variables: { input: { id: campaign.id } },
      onCompleted: (res) => {
        setDeletingId(null);
        const payload = res.deleteReceiptCampaign;
        if (payload?.success) {
          showAlert(payload.message || "Campaign deleted.", "success");
          setPendingDelete(null);
          onChanged();
        } else {
          showAlert(payload?.message ?? "Couldn't delete the campaign.", "error");
        }
      },
      onError: (err) => {
        setDeletingId(null);
        showAlert(`Delete failed: ${err.message}`, "error");
      },
    });
  };

  if (campaigns.length === 0) {
    return (
      <SparkEmptyState
        illustration="receipts"
        title="No campaigns yet."
        body="Create one to start collecting consumer receipts and paying rewards."
      />
    );
  }

  if (filteredCampaigns.length === 0) {
    return (
      <SparkEmptyState
        illustration="receipts"
        title="No campaigns match your search."
        body="Clear the search filter to view all rebate campaigns."
      />
    );
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        {filteredCampaigns.map((c) => (
          <CampaignCard
            key={c.id}
            campaign={c}
            selected={c.id === selectedId}
            onSelect={() => onSelect(c)}
            onEdit={() => onEdit(c)}
            onToggleActive={(next) => toggleActive(c, next)}
            onDelete={() => setPendingDelete(c)}
            toggling={togglingId === c.id}
            deleting={deletingId === c.id}
          />
        ))}
      </div>

      {pendingDelete && (
        <Suspense fallback={null}>
        <ConfirmDialog
          title="Delete campaign?"
          kicker="Delete"
          tone="danger"
          confirmLabel="Delete campaign"
          busy={deletingId === pendingDelete.id}
          body={
            <>
              <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                {pendingDelete.name}
              </span>{" "}
              will be removed. Campaigns with existing receipts are archived
              instead of permanently deleted. This can't be undone.
            </>
          }
          onConfirm={() => confirmDelete(pendingDelete)}
          onCancel={() => {
            if (deletingId) return;
            setPendingDelete(null);
          }}
        />
        </Suspense>
      )}
    </>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div>
    <label className="label-mini block mb-1.5">{label}</label>
    {children}
  </div>
);

// Small file-picker with an inline preview thumbnail. Upload itself happens
// in the parent's onPick (async, blob-name state lives there) — this
// component is presentation-only.
const ImagePickerField: React.FC<{
  previewUrl: string;
  uploading: boolean;
  onPick: (file: File | null) => void;
  emptyLabel: string;
}> = ({ previewUrl, uploading, onPick, emptyLabel }) => (
  <label
    className="flex items-center gap-3 rounded-xl border border-dashed cursor-pointer p-2"
    style={{ borderColor: "var(--spark-border)" }}
  >
    {previewUrl ? (
      <img
        src={previewUrl}
        alt=""
        className="h-10 w-16 rounded-lg object-cover flex-shrink-0"
      />
    ) : (
      <div
        className="h-10 w-16 rounded-lg flex-shrink-0 flex items-center justify-center text-[10px]"
        style={{ background: inkRgba(0.06), color: "var(--spark-text-meta)" }}
      >
        none
      </div>
    )}
    <span className="text-xs" style={{ color: "var(--spark-text-secondary)" }}>
      {uploading ? "Uploading…" : previewUrl ? "Replace" : emptyLabel}
    </span>
    <input
      type="file"
      accept="image/*"
      className="hidden"
      disabled={uploading}
      onChange={(e) => {
        const file = e.target.files?.[0] ?? null;
        e.target.value = "";
        onPick(file);
      }}
    />
  </label>
);

// Strip a leading "$" for editing the numeric reward in the form.
function stripMoney(raw: string | null | undefined): string {
  if (raw == null) return "";
  return String(raw).trim().replace(/^\$/, "");
}

export default function SparkReceipts() {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  // Bumped to refetch the campaigns list / queue after a mutation.
  const [campaignsKey, setCampaignsKey] = useState(0);
  const [queueKey, setQueueKey] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("pending");
  const [campaignFilter, setCampaignFilter] = useState<"all" | "active" | "paused">("all");
  const [briefCopied, setBriefCopied] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);

  const [meta, setMeta] = useState<{
    total: number;
    selected: Campaign | null;
    rollup: RebateProgramRollup;
    campaigns: readonly Campaign[];
  }>({
    total: 0,
    selected: null,
    rollup: {
      totalCampaigns: 0,
      activeCampaigns: 0,
      pausedCampaigns: 0,
      totalPending: 0,
      awaitingPayoutUsd: 0,
      totalPaidUsd: 0,
      remainingBudgetUsd: 0,
      cappedCampaigns: 0,
    },
    campaigns: [],
  });

  const onMeta = useCallback(
    (m: {
      total: number;
      selected: Campaign | null;
      rollup: RebateProgramRollup;
      campaigns: readonly Campaign[];
    }) => setMeta(m),
    [],
  );

  const refreshAll = useCallback(() => {
    setCampaignsKey((k) => k + 1);
    setQueueKey((k) => k + 1);
  }, []);

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (c: Campaign) => {
    setEditing(c);
    setModalOpen(true);
  };

  const handleCopyRebateBrief = async () => {
    const r = meta.rollup;
    const lines = [
      `Rebate Ops Brief — ${r.totalCampaigns} campaigns (${r.activeCampaigns} active · ${r.pausedCampaigns} paused)`,
      `Pending Review: ${r.totalPending} · Awaiting Payout: $${r.awaitingPayoutUsd.toFixed(2)} · Total Paid: $${r.totalPaidUsd.toFixed(2)}${r.cappedCampaigns > 0 ? ` · Remaining Budget: $${r.remainingBudgetUsd.toFixed(2)}` : ""}`,
      "",
      ...meta.campaigns.slice(0, 15).map(
        (c) =>
          `• ${c.name} [${c.isActive ? "Active" : "Paused"}] — ${c.pendingCount} pending · ${c.validatedCount} validated · ${c.paidCount} paid (${formatMoney(c.totalPaid) || "$0.00"} paid)`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setBriefCopied(true);
      showAlert("Copied Rebate Ops Brief to clipboard.", "success");
      window.setTimeout(() => setBriefCopied(false), 2000);
    } catch {
      showAlert("Could not copy Rebate Ops Brief.", "error");
    }
  };

  const handleExportCampaignsCsv = () => {
    const headers = [
      "Campaign",
      "Status",
      "Product",
      "Reward",
      "Pending",
      "Validated",
      "Paid",
      "Total Paid",
      "Budget Cap",
      "Remaining Budget",
    ];
    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...meta.campaigns.map((c) =>
        [
          c.name,
          c.isActive ? "Active" : "Paused",
          c.product ?? "",
          c.rewardAmount ?? "",
          c.pendingCount,
          c.validatedCount,
          c.paidCount,
          c.totalPaid ?? "",
          c.budgetCap ?? "",
          c.budgetRemaining ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];
    downloadCsvFile(
      "spark-rebate-campaigns.csv",
      `\uFEFF${lines.join("\n")}\n`,
    );
  };

  const selected = meta.selected;

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow={`Rebate program · ${meta.total} campaign${meta.total === 1 ? "" : "s"}`}
          title="Receipt campaigns."
          support="Always-on rebates. Share a campaign link, consumers upload a receipt + their PayPal, you validate it and pay the reward."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {meta.total > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyRebateBrief()}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={ghostButton}
                  >
                    {briefCopied ? <Check size={13} /> : <Copy size={13} />}
                    {briefCopied ? "Brief copied" : "Copy Rebate Ops Brief"}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCampaignsCsv}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={ghostButton}
                  >
                    <Download size={13} />
                    Export CSV
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={openNew}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={limeButton}
              >
                <Plus size={14} />
                New campaign
              </button>
            </div>
          }
        />

        {meta.total > 0 ? (
          <div className="space-y-3">
            <div
              className="grid grid-cols-2 lg:grid-cols-4 rounded-xl overflow-hidden"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
              aria-label="Rebate program KPI summary"
            >
              {[
                {
                  label: "Total pending",
                  value: meta.rollup.totalPending.toLocaleString(),
                  tone:
                    meta.rollup.totalPending > 0
                      ? "var(--spark-orange)"
                      : "var(--spark-text)",
                },
                {
                  label: "Awaiting payout",
                  value: `$${meta.rollup.awaitingPayoutUsd.toFixed(2)}`,
                  tone: "var(--spark-text)",
                },
                {
                  label: "Total paid",
                  value: `$${meta.rollup.totalPaidUsd.toFixed(2)}`,
                  tone: "var(--spark-ok-ink, var(--spark-lime))",
                },
                {
                  label: "Remaining budget",
                  value:
                    meta.rollup.cappedCampaigns > 0
                      ? `$${meta.rollup.remainingBudgetUsd.toFixed(2)}`
                      : "Uncapped",
                  tone: "var(--spark-text)",
                },
              ].map((stat, idx) => (
                <div
                  key={stat.label}
                  className="px-4 py-3"
                  style={{
                    borderRight:
                      idx < 3 ? "1px solid var(--spark-border)" : undefined,
                  }}
                >
                  <div
                    className="text-[11px] font-medium"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {stat.label}
                  </div>
                  <div
                    className="text-lg font-bold tabular-nums mt-0.5"
                    style={{ color: stat.tone }}
                  >
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="pill-group" role="group" aria-label="Filter rebate campaigns">
              {(
                [
                  ["all", `All (${meta.rollup.totalCampaigns})`],
                  ["active", `Active (${meta.rollup.activeCampaigns})`],
                  ["paused", `Paused (${meta.rollup.pausedCampaigns})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCampaignFilter(k)}
                  className={`pill-btn ${campaignFilter === k ? "on" : ""}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Campaign list */}
        <Suspense fallback={<PanelSkeleton label="Loading campaigns" />}>
          <CampaignList
            tenantId={tenantId}
            refreshKey={campaignsKey}
            selectedId={selectedId}
            statusFilter={campaignFilter}
            onSelect={(c) =>
              setSelectedId((prev) => (prev === c.id ? null : c.id))
            }
            onEdit={openEdit}
            onChanged={refreshAll}
            onMeta={onMeta}
          />
        </Suspense>

        {/* Selected campaign's submissions queue */}
        {selected && (
          <div className="space-y-4">
            <div
              className="flex items-end justify-between flex-wrap gap-3 pt-2"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              <div>
                <p className="label-mini">SUBMISSIONS</p>
                <h2 className="display text-2xl font-bold mt-1">
                  {selected.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.14em",
                  color: "var(--spark-text-meta)",
                }}
              >
                ✕ CLOSE QUEUE
              </button>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-2">
              {TABS.map((t) => {
                const on = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className="px-4 py-2 rounded-xl text-sm font-semibold transition"
                    style={{
                      background: on ? "var(--spark-selected-bg)" : "transparent",
                      color: on ? "var(--spark-selected-ink)" : "var(--spark-text)",
                      border: `1px solid ${
                        on ? "var(--spark-lime)" : "var(--spark-border)"
                      }`,
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <Suspense fallback={<PanelSkeleton label="Loading submissions" />}>
              <SubmissionsQueue
                key={`${selected.id}:${tab}`}
                campaignId={selected.id}
                tab={tab}
                refreshKey={queueKey}
                onQueueChanged={() => setCampaignsKey((k) => k + 1)}
              />
            </Suspense>
          </div>
        )}
      </div>

      {modalOpen && (
        <CampaignFormModal
          tenantId={tenantId}
          existing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={refreshAll}
        />
      )}
    </Layout>
  );
}
