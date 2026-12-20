import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { Check, ChevronDown, Copy, CreditCard, Download, Link2, Printer } from "lucide-react";
import { apiOrigin } from "@/api/httpClient";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { formatMetaDate } from "@/public/program/PublicProgram";
import { PublicShareHeader } from "@/public/shared/PublicShareHeader";
import { RecapDocument } from "@/recap/RecapDocument";
import {
  buildSingleInvoiceLineItemsCsv,
  formatInvoiceApSummary,
  sanitizeInvoiceCsvFilename,
} from "@/components/pages/billing/billingApHelpers";

/**
 * Public, no-login invoice — /invoice/:token.
 *
 * Renders on Spark's light editorial paper (`RecapDocument page`) with crisp
 * tabular-nums line items, Print/Save PDF, and direct backend PDF download.
 */

type PublicLineItem = {
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
};

type PublicInvoiceData = {
  number: string;
  status: string;
  clientName: string;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  notes: string | null;
  subtotal: string;
  taxRate: string;
  taxAmount: string;
  total: string;
  lineItems: PublicLineItem[];
};

type ApiError = { error: string; message: string };

const INK = "var(--recap-text, #14160f)";
const MUTED = "var(--recap-muted, #5c6154)";
const BORDER = "var(--recap-border, #e2e4d8)";

function errorCopy(status: number, code: string, serverMessage?: string): string {
  if (status === 410 || code === "expired" || code === "revoked" || code === "void") {
    return "This invoice link is no longer active. Ask your Ignite contact for an up-to-date copy.";
  }
  if (
    status === 400 ||
    code === "invalid" ||
    code === "bad_token" ||
    code === "not_found"
  ) {
    return "This invoice link isn't valid. Double-check the link or ask for a new one.";
  }
  return serverMessage || "We couldn't load this invoice. Please try again.";
}

const num = (raw: string | null | undefined): number => {
  if (raw == null) return 0;
  const n = Number(String(raw).trim().replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const formatMoney = (raw: string | null | undefined, currency: string): string => {
  const code = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).format(num(raw));
  } catch {
    return `${code} ${num(raw).toFixed(2)}`;
  }
};

const formatDate = (raw: string | null | undefined): string => {
  if (!raw) return "—";
  return formatMetaDate(raw) || raw;
};

const statusBadgeStyle = (status: string): { label: string; bg: string; color: string; border: string } => {
  switch (status) {
    case "paid":
      return {
        label: "Paid",
        bg: "rgba(63, 92, 18, 0.11)",
        color: "#2b4c08",
        border: "rgba(63, 92, 18, 0.28)",
      };
    case "sent":
      return {
        label: "Sent",
        bg: "rgba(12, 88, 136, 0.1)",
        color: "#0c5888",
        border: "rgba(12, 88, 136, 0.25)",
      };
    case "void":
      return {
        label: "Void",
        bg: "rgba(210, 72, 27, 0.1)",
        color: "#a8340f",
        border: "rgba(210, 72, 27, 0.28)",
      };
    case "draft":
      return {
        label: "Draft",
        bg: "#f4f5ef",
        color: "#5c6154",
        border: "#e2e4d8",
      };
    default:
      return {
        label: (status || "Open").charAt(0).toUpperCase() + (status || "open").slice(1).toLowerCase(),
        bg: "#f4f5ef",
        color: "#5c6154",
        border: "#e2e4d8",
      };
  }
};

const TotalRow: React.FC<{ label: string; value: string; strong?: boolean }> = ({
  label,
  value,
  strong,
}) => (
  <div className="flex items-center justify-between gap-6">
    <span
      className={strong ? "text-base font-bold" : "text-sm"}
      style={{ color: strong ? INK : MUTED }}
    >
      {label}
    </span>
    <span
      className={`tab-num ${strong ? "display text-xl font-bold" : "text-sm font-medium"}`}
      style={{ color: INK, letterSpacing: strong ? "-0.02em" : undefined }}
    >
      {value}
    </span>
  </div>
);

const PublicInvoice: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const origin = useMemo(apiOrigin, []);

  const endpoint = token
    ? `${origin}/api/public/invoice/${encodeURIComponent(token)}`
    : "";
  const pdfUrl = token
    ? `${origin}/api/public/invoice/${encodeURIComponent(token)}/pdf`
    : "";

  const [invoice, setInvoice] = useState<PublicInvoiceData | null>(null);
  const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedAp, setCopiedAp] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payNotice, setPayNotice] = useState<string | null>(null);
  const [mobileExportOpen, setMobileExportOpen] = useState(false);
  const mobileExportRef = useRef<HTMLDivElement | null>(null);
  const copyLinkTimerRef = useRef<number | null>(null);
  const copyApTimerRef = useRef<number | null>(null);

  useDismissableLayer(
    mobileExportOpen,
    () => setMobileExportOpen(false),
    mobileExportRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  useEffect(() => {
    return () => {
      if (copyLinkTimerRef.current != null) window.clearTimeout(copyLinkTimerRef.current);
      if (copyApTimerRef.current != null) window.clearTimeout(copyApTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!endpoint) {
      setLoading(false);
      setLoadErr({ error: "invalid", message: errorCopy(400, "invalid") });
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(endpoint)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          const code = (json as ApiError).error || "invalid";
          setLoadErr({
            error: code,
            message: errorCopy(res.status, code, (json as ApiError).message),
          });
          setInvoice(null);
        } else {
          const payload =
            (json as { invoice?: PublicInvoiceData }).invoice ?? null;
          if (payload) {
            setInvoice(payload);
            setLoadErr(null);
          } else {
            setLoadErr({ error: "invalid", message: errorCopy(400, "invalid") });
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadErr({
          error: "network",
          message:
            "We couldn't reach the server. Check your connection and try again.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint]);

  if (loading) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <div data-public-leavebehind="invoice">
          <RecapDocument page status="Invoice">
            <main
              className="recap-doc-body space-y-6"
              aria-busy="true"
              aria-label="Loading invoice"
            >
              <div
                className="rounded-xl p-6 sm:p-8 space-y-6"
                style={{ background: "#ffffff", border: `1px solid ${BORDER}` }}
              >
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-2">
                    <div className="skeleton-block rounded" style={{ height: 11, width: 72 }} />
                    <div className="skeleton-block rounded-lg" style={{ height: 34, width: 196 }} />
                    <div className="skeleton-block rounded" style={{ height: 14, width: 164 }} />
                  </div>
                  <div className="space-y-2 flex flex-col items-end">
                    <div className="skeleton-block rounded-md" style={{ height: 26, width: 74 }} />
                    <div className="skeleton-block rounded" style={{ height: 12, width: 124 }} />
                    <div className="skeleton-block rounded" style={{ height: 12, width: 116 }} />
                  </div>
                </div>
                <div
                  className="rounded-xl p-4 space-y-3"
                  style={{ border: `1px solid ${BORDER}` }}
                >
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center justify-between gap-4">
                      <div className="skeleton-block rounded" style={{ height: 14, width: "54%" }} />
                      <div className="skeleton-block rounded" style={{ height: 14, width: 88 }} />
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <div className="w-full sm:w-72 space-y-2">
                    <div className="skeleton-block rounded ml-auto" style={{ height: 14, width: 180 }} />
                    <div className="skeleton-block rounded ml-auto" style={{ height: 22, width: 220 }} />
                  </div>
                </div>
              </div>
            </main>
          </RecapDocument>
        </div>
      </PublicPaperAppearanceGuard>
    );
  }

  if (loadErr || !invoice) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Invoice"
          title={
            loadErr?.error === "expired" ||
            loadErr?.error === "revoked" ||
            loadErr?.error === "void"
              ? "This invoice link has expired."
              : "We couldn't open this invoice."
          }
          message={loadErr?.message ?? errorCopy(400, "invalid")}
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const badge = statusBadgeStyle(invoice.status);
  const currency = invoice.currency || "USD";
  const normalizedStatus = (invoice.status || "").trim().toLowerCase();
  const canPayOnline =
    Boolean(token) &&
    (normalizedStatus === "unpaid" ||
      normalizedStatus === "sent" ||
      normalizedStatus === "overdue" ||
      normalizedStatus === "open");

  const handlePayNow = async () => {
    if (!token || paying) return;
    setPaying(true);
    setPayNotice(null);
    try {
      const res = await fetch(
        `${origin}/api/public/invoice/${encodeURIComponent(token)}/checkout`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        checkout_url?: string;
        url?: string;
        enabled?: boolean;
        online_payments_enabled?: boolean;
        message?: string;
        error?: string;
      };
      if (
        res.status === 404 ||
        res.status === 501 ||
        res.status === 503 ||
        json.enabled === false ||
        json.online_payments_enabled === false
      ) {
        setPayNotice(
          json.message ||
            "Online payments aren't enabled for this invoice yet. Use the payment instructions in the notes below or contact Ignite.",
        );
        return;
      }
      if (!res.ok) {
        setPayNotice(
          json.message ||
            json.error ||
            "We couldn't start online checkout right now. Please try again shortly.",
        );
        return;
      }
      const redirectUrl = (json.checkoutUrl || json.checkout_url || json.url || "").trim();
      if (/^https?:\/\//i.test(redirectUrl)) {
        window.location.assign(redirectUrl);
        return;
      }
      setPayNotice(
        json.message ||
          "Online payments aren't enabled for this invoice yet. Use the payment instructions in the notes below or contact Ignite.",
      );
    } catch {
      setPayNotice(
        "We couldn't reach the payment service right now. Please try again shortly.",
      );
    } finally {
      setPaying(false);
    }
  };

  const handleCopyLink = async (): Promise<boolean> => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (!shareUrl) return false;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      if (copyLinkTimerRef.current != null) window.clearTimeout(copyLinkTimerRef.current);
      copyLinkTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2000);
      return true;
    } catch {
      /* clipboard unavailable */
      return false;
    }
  };

  const handleCopyApSummary = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    const text = formatInvoiceApSummary(invoice, {
      shareUrl: shareUrl || undefined,
      pdfUrl: pdfUrl || undefined,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAp(true);
      if (copyApTimerRef.current != null) window.clearTimeout(copyApTimerRef.current);
      copyApTimerRef.current = window.setTimeout(() => setCopiedAp(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleDownloadLineItemsCsv = () => {
    const csv = buildSingleInvoiceLineItemsCsv(invoice);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeInvoiceCsvFilename(invoice.number);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <PublicPaperAppearanceGuard className="min-h-dvh">
      <div data-public-leavebehind="invoice">
        <RecapDocument
          page
          brandName={invoice.clientName}
          status={badge.label}
          actions={
            <div
              data-no-print="true"
              className="no-print print:hidden spark-leavebehind-toolbar flex items-center gap-2 flex-wrap"
            >
              <div className="hidden sm:inline-flex items-center gap-2 flex-wrap">
                <PublicShareHeader
                  embedded
                  ariaLabel="Invoice share and print actions"
                  copyButtonTestId="public-invoice-copy-link-btn"
                  onCopyLink={handleCopyLink}
                  extraActions={
                    <>
                      <button
                        type="button"
                        data-testid="public-invoice-copy-ap-btn"
                        onClick={() => void handleCopyApSummary()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                        style={{
                          background: "#ffffff",
                          color: INK,
                          border: `1px solid ${BORDER}`,
                        }}
                        title="Copy an AP remittance summary with line items, dates, and total"
                      >
                        {copiedAp ? (
                          <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <span>{copiedAp ? "AP summary copied" : "Copy AP summary"}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="public-invoice-csv-btn"
                        onClick={handleDownloadLineItemsCsv}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                        style={{
                          background: "#ffffff",
                          color: INK,
                          border: `1px solid ${BORDER}`,
                        }}
                        title="Download line items as CSV for QuickBooks, Bill.com, or NetSuite"
                      >
                        <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                        <span>Line items CSV</span>
                      </button>
                    </>
                  }
                />
              </div>

              <div ref={mobileExportRef} className="relative sm:hidden">
                <button
                  type="button"
                  data-testid="public-invoice-mobile-export-btn"
                  aria-haspopup="menu"
                  aria-expanded={mobileExportOpen}
                  onClick={() => setMobileExportOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    background: "#ffffff",
                    color: INK,
                    border: `1px solid ${BORDER}`,
                  }}
                >
                  <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Export</span>
                  <ChevronDown
                    size={12}
                    strokeWidth={1.75}
                    className={`transition-transform duration-150 ${mobileExportOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {mobileExportOpen ? (
                  <div
                    role="menu"
                    aria-label="Export invoice actions"
                    data-testid="public-invoice-mobile-export-menu"
                    className="absolute right-0 mt-1.5 w-48 rounded-xl p-1.5 z-30 space-y-0.5"
                    style={{
                      background: "#ffffff",
                      border: `1px solid ${BORDER}`,
                      boxShadow: "0 12px 28px rgba(20, 22, 15, 0.12)",
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void handleCopyLink();
                        setMobileExportOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                      style={{ color: INK }}
                    >
                      {copiedLink ? (
                        <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Link2 size={13} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{copiedLink ? "Link copied" : "Copy link"}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void handleCopyApSummary();
                        setMobileExportOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                      style={{ color: INK }}
                    >
                      {copiedAp ? (
                        <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{copiedAp ? "AP summary copied" : "Copy AP summary"}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMobileExportOpen(false);
                        handleDownloadLineItemsCsv();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                      style={{ color: INK }}
                    >
                      <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Line items CSV</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMobileExportOpen(false);
                        window.print();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                      style={{ color: INK }}
                    >
                      <Printer size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Print</span>
                    </button>
                  </div>
                ) : null}
              </div>

              {canPayOnline ? (
                <button
                  type="button"
                  data-testid="public-invoice-pay-now-btn"
                  disabled={paying}
                  onClick={() => void handlePayNow()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90 cursor-pointer disabled:opacity-55 border-0"
                  style={{
                    background: "#2b4c08",
                    color: "#ffffff",
                  }}
                  title="Pay this invoice online"
                >
                  <CreditCard size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>{paying ? "Starting checkout…" : "Pay now"}</span>
                </button>
              ) : null}

              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90"
                style={{
                  background: INK,
                  color: "#ffffff",
                  textDecoration: "none",
                }}
                title="Download this invoice as a PDF"
              >
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Download PDF</span>
              </a>
            </div>
          }
        >
      <main className="recap-doc-body space-y-6">
        {payNotice ? (
          <div
            role="status"
            data-no-print="true"
            data-testid="public-invoice-pay-notice"
            className="no-print print:hidden rounded-xl px-4 py-3 text-xs leading-relaxed"
            style={{
              background: "#f8f8f4",
              color: MUTED,
              border: `1px solid ${BORDER}`,
            }}
          >
            {payNotice}
          </div>
        ) : null}
        <div
          className="rounded-xl p-6 sm:p-8"
          style={{
            background: "#ffffff",
            border: `1px solid ${BORDER}`,
          }}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 flex-wrap spark-print-keep-together">
            <div>
              <p
                className="mono text-xs font-semibold"
                style={{ letterSpacing: "0.18em", color: MUTED }}
              >
                INVOICE
              </p>
              <h1
                className="editorial-serif text-3xl sm:text-4xl font-medium mt-1 tab-num"
                style={{ letterSpacing: "-0.02em", color: INK }}
              >
                {invoice.number}
              </h1>
              <p className="text-sm mt-2" style={{ color: MUTED }}>
                Billed to{" "}
                <span className="font-semibold" style={{ color: INK }}>
                  {invoice.clientName}
                </span>
              </p>
            </div>
            <div className="text-right">
              <span
                className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold"
                style={{
                  background: badge.bg,
                  color: badge.color,
                  border: `1px solid ${badge.border}`,
                }}
              >
                {badge.label}
              </span>
              <p className="text-xs mt-3 tab-num" style={{ color: MUTED }}>
                Issued <strong style={{ color: INK }}>{formatDate(invoice.issueDate)}</strong>
              </p>
              <p className="text-xs mt-1 tab-num" style={{ color: MUTED }}>
                Due <strong style={{ color: INK }}>{formatDate(invoice.dueDate)}</strong>
              </p>
            </div>
          </div>

          {/* Line-item table */}
          <div
            className="mt-7 overflow-x-auto rounded-xl"
            style={{ border: `1px solid ${BORDER}` }}
          >
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr
                  className="text-xs font-semibold"
                  style={{
                    color: MUTED,
                    background: "#f8f8f4",
                  }}
                >
                  <th className="text-left font-semibold px-4 py-2.5">Description</th>
                  <th className="text-right font-semibold px-4 py-2.5 whitespace-nowrap">
                    Qty
                  </th>
                  <th className="text-right font-semibold px-4 py-2.5 whitespace-nowrap">
                    Unit price
                  </th>
                  <th className="text-right font-semibold px-4 py-2.5 whitespace-nowrap">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoice.lineItems.map((li, idx) => (
                  <tr
                    key={idx}
                    style={{ borderTop: `1px solid ${BORDER}` }}
                  >
                    <td className="px-4 py-3" style={{ color: INK }}>
                      {li.description}
                    </td>
                    <td
                      className="px-4 py-3 text-right tab-num whitespace-nowrap"
                      style={{ color: MUTED }}
                    >
                      {li.quantity}
                    </td>
                    <td
                      className="px-4 py-3 text-right tab-num whitespace-nowrap"
                      style={{ color: MUTED }}
                    >
                      {formatMoney(li.unitPrice, currency)}
                    </td>
                    <td
                      className="px-4 py-3 text-right tab-num font-semibold whitespace-nowrap"
                      style={{ color: INK }}
                    >
                      {formatMoney(li.amount, currency)}
                    </td>
                  </tr>
                ))}
                {invoice.lineItems.length === 0 && (
                  <tr style={{ borderTop: `1px solid ${BORDER}` }}>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-center text-sm"
                      style={{ color: MUTED }}
                    >
                      No line items.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="mt-5 flex justify-end spark-print-keep-together">
            <div className="w-full sm:w-72 space-y-2">
              <TotalRow
                label="Subtotal"
                value={formatMoney(invoice.subtotal, currency)}
              />
              <TotalRow
                label={`Tax (${stripPct(invoice.taxRate)}%)`}
                value={formatMoney(invoice.taxAmount, currency)}
              />
              <div
                className="pt-2.5"
                style={{ borderTop: `1px solid ${BORDER}` }}
              >
                <TotalRow
                  label="Total"
                  value={formatMoney(invoice.total, currency)}
                  strong
                />
              </div>
            </div>
          </div>

          {/* Notes */}
          {invoice.notes && (
            <div
              className="mt-7 pt-5 spark-print-keep-together"
              style={{ borderTop: `1px solid ${BORDER}` }}
            >
              <p
                className="mono text-xs font-semibold mb-1.5"
                style={{ letterSpacing: "0.16em", color: MUTED }}
              >
                NOTES
              </p>
              <p
                className="text-sm whitespace-pre-wrap leading-relaxed"
                style={{ color: INK }}
              >
                {invoice.notes}
              </p>
            </div>
          )}
        </div>

        <footer
          className="text-center mono text-xs pb-4"
          style={{ letterSpacing: "0.16em", color: MUTED }}
        >
          SPARK BY IGNITE · INVOICE
        </footer>
      </main>
        </RecapDocument>
      </div>
    </PublicPaperAppearanceGuard>
  );
};

function stripPct(raw: string | null | undefined): string {
  if (raw == null) return "0";
  const v = String(raw).trim().replace(/[$%,]/g, "");
  return v || "0";
}

export default PublicInvoice;
