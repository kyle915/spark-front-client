import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { ChevronDown } from "lucide-react";
import useTenantPublic from "@/public/form/hooks/useTenantPublic";
import { gqlRequest } from "@/public/api/graphqlClient";
import { QUERY_PUBLIC_TENANT_THEME } from "@/public/api/queries/PublicThemeTenant.query";
import PublicDeadLink from "@/public/PublicDeadLink";
import { SparkIllustration } from "@/shared/SparkIllustration";
import {
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import {
  RECEIPT_UPLOAD_PREP,
  prepareImageForUpload,
} from "@/utils/compressImageForUpload";

/**
 * Public, no-auth consumer rebate upload page.
 *
 * Reached at /c/:slug where :slug identifies an always-on per-client
 * receipt campaign. No token, no login, no tenant guard — the slug is the
 * only handle. Hits two plain REST endpoints on the backend (same
 * /api/public surface the per-event ReceiptUpload page uses):
 *
 *   GET  {API_ORIGIN}/api/public/campaigns/:slug         -> campaign info
 *   POST {API_ORIGIN}/api/public/campaigns/:slug/submit  -> multipart upload
 *
 * Flow: brand runs a campaign ("Get $5 back"), a consumer photographs a
 * purchase receipt, drops their PayPal handle, and submits. An admin later
 * validates it and pays the reward via PayPal.
 *
 * Mobile-first: a single photo picker (camera-capture friendly), a required
 * PayPal handle, and a few optional fields.
 *
 * Branded per client: once the campaign resolves we have its tenant's
 * `request_url_name` (piggybacked on the REST payload — see
 * `_campaign_display_payload` in receipts/views.py). We query the same
 * no-auth tenantPublic / tenantThemePublic GraphQL queries the external
 * request form uses, but deliberately do NOT route through the shared
 * useTenantThemePublic hook or CSS var(--color-x, <fallback>) syntax at all.
 * Two reasons: (1) that hook applies its result globally via
 * document.documentElement.style, which would leak into other routes; (2)
 * more fundamentally, src/index.css ships a site-wide default DaisyUI theme
 * ("spark-v2", near-black) that unconditionally defines --color-base-200 etc.
 * at :root, so a var(--color-x, <literal>) fallback never actually triggers
 * — it silently resolves to Spark's own admin-console theme instead of this
 * page's neutral cream/white default. Fetched theme values are kept in
 * `brandVars` (below) and resolved to real literal colors via the `pick()`
 * helper at the bottom of this file, bypassing CSS custom properties
 * entirely. We try the `dark` scheme first, then `light`, since the
 * /customize-theme editor defaults to creating a light-scheme row.
 */

type CampaignInfo = {
  name?: string;
  brandName?: string;
  tenantRequestUrlName?: string;
  brandLogoUrl?: string | null;
  brandVars?: Record<string, string> | null;
  headline?: string;
  description?: string;
  product?: string;
  rewardAmount?: string;
  rewardLabel?: string;
  isActive?: boolean;
  heroImage?: string | null;
  productImage?: string | null;
};

type PrecheckResult = {
  status?: string;
  confidence?: number | null;
  summary?: string;
  storeName?: string;
  purchaseDate?: string;
  amount?: string;
  matchedProduct?: string;
};

type ClaimStatus = {
  receiptCode?: string;
  stage?: "received" | "validated" | "paid" | "rejected";
  status?: string;
  rewardLabel?: string;
  payoutMethod?: string;
  maskedHandle?: string;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  paidAt?: string | null;
  reviewNote?: string;
};

type ApiError = {
  error: string;
  message: string;
};

// Derive the API base from the GraphQL endpoint env var (scheme + host).
// Vite inlines import.meta.env at build time, so VITE_GRAPHQL_ENDPOINT
// like https://host/api/vNNN/graphql/clients yields https://host here.
// Mirrors ReceiptUpload.tsx so we never wire a second env var for one REST
// base.
function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

// Friendly copy for the documented backend error codes. Falls back to the
// server message (or a generic line) for anything unmapped.
function errorCopy(code: string, serverMessage?: string): string {
  switch (code) {
    case "image_required":
      return "Please attach a photo of your receipt before submitting.";
    case "too_large":
      return "That photo is too large. Try a smaller image or lower resolution.";
    case "unsupported_type":
      return "That file type isn't supported. Please upload a JPG or PNG photo.";
    case "upload_failed":
      return "Something went wrong saving your receipt. Please try again in a moment.";
    case "create_failed":
      return "We couldn't record your submission. Please try again in a moment.";
    case "not_found":
      return "This rebate isn't available right now. Double-check the link or ask for a new one.";
    default:
      return serverMessage || "Something went wrong. Please try again.";
  }
}

const CampaignUpload: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();

  const origin = useMemo(apiOrigin, []);
  const infoEndpoint = slug
    ? `${origin}/api/public/campaigns/${encodeURIComponent(slug)}`
    : "";
  const precheckEndpoint = slug
    ? `${origin}/api/public/campaigns/${encodeURIComponent(slug)}/precheck`
    : "";
  const submitEndpoint = slug
    ? `${origin}/api/public/campaigns/${encodeURIComponent(slug)}/submit`
    : "";
  const claimEndpointFor = useCallback(
    (token: string) =>
      slug
        ? `${origin}/api/public/campaigns/${encodeURIComponent(slug)}/claim/${encodeURIComponent(token)}`
        : "",
    [origin, slug],
  );

  const [campaign, setCampaign] = useState<CampaignInfo | null>(null);
  const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  // Form state.
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [prechecking, setPrechecking] = useState(false);
  const [precheckInfo, setPrecheckInfo] = useState<PrecheckResult | null>(null);
  const [precheckAutoFilled, setPrecheckAutoFilled] = useState(false);
  const pickGenRef = useRef(0);
  const touchedFieldsRef = useRef<Set<string>>(new Set());
  const [brandVars, setBrandVars] = useState<Record<string, string> | null>(
    null,
  );
  const [payoutMethod, setPayoutMethod] = useState<"paypal" | "venmo">("paypal");
  const [payoutHandle, setPayoutHandle] = useState("");
  const [storeName, setStoreName] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [amount, setAmount] = useState("");
  const [product, setProduct] = useState("");
  const [consumerName, setConsumerName] = useState("");
  const [consumerEmail, setConsumerEmail] = useState("");
  const [consumerPhone, setConsumerPhone] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Optional demo-attribution & stateless claim-status query params.
  const initialQuery = useMemo(() => {
    if (typeof window === "undefined") {
      return { eventToken: "", eventId: "", claim: "" };
    }
    const qs = new URLSearchParams(window.location.search);
    return {
      eventToken: (qs.get("eventToken") || qs.get("event_token") || "").trim(),
      eventId: (qs.get("eventId") || qs.get("event_id") || "").trim(),
      claim: (qs.get("claim") || "").trim(),
    };
  }, []);
  const attributionParams = useMemo(
    () => ({
      eventToken: initialQuery.eventToken,
      eventId: initialQuery.eventId,
    }),
    [initialQuery.eventId, initialQuery.eventToken],
  );

  const [claimToken, setClaimToken] = useState<string>(initialQuery.claim);
  const [claimStatus, setClaimStatus] = useState<ClaimStatus | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);
  const [claimErr, setClaimErr] = useState<string | null>(null);
  const [copiedStatusLink, setCopiedStatusLink] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [done, setDone] = useState(Boolean(initialQuery.claim));

  // Load campaign details on mount. A missing OR inactive campaign 404s.
  useEffect(() => {
    if (!infoEndpoint) return;
    let cancelled = false;
    setLoading(true);
    fetch(infoEndpoint)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          const code = (json as ApiError).error || "not_found";
          setLoadErr({
            error: code,
            message: errorCopy(code, (json as ApiError).message),
          });
          setCampaign(null);
        } else {
          setCampaign((json as { campaign?: CampaignInfo }).campaign ?? {});
          setLoadErr(null);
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
  }, [infoEndpoint]);

  // Brand theming — prefer the inline brandLogoUrl + brandVars returned on
  // the single GET /api/public/campaigns/:slug response (1-request LTE load),
  // falling back to GraphQL only for older payloads without inline branding.
  const hasInlineTheme =
    campaign?.brandVars != null && Object.keys(campaign.brandVars).length > 0;
  const hasInlineLogo = Boolean(campaign?.brandLogoUrl);
  const tenantSlug = campaign?.tenantRequestUrlName || undefined;
  const { tenant, hasImage } = useTenantPublic({
    slug: hasInlineLogo ? undefined : tenantSlug,
  });
  const resolvedLogoUrl =
    campaign?.brandLogoUrl || (hasImage ? tenant?.image : null) || null;

  useEffect(() => {
    if (hasInlineTheme && campaign?.brandVars) {
      setBrandVars(campaign.brandVars);
      return;
    }
    if (!tenantSlug) {
      setBrandVars(null);
      return;
    }
    let cancelled = false;
    async function loadTheme() {
      for (const scheme of ["LIGHT", "DARK"]) {
        try {
          const result = await gqlRequest<{
            tenantThemePublic: { cssVariables: Record<string, string> } | null;
          }>(QUERY_PUBLIC_TENANT_THEME, {
            requestUrlName: tenantSlug,
            colorScheme: scheme,
          });
          const vars = result?.tenantThemePublic?.cssVariables;
          if (vars && Object.keys(vars).length > 0) {
            if (!cancelled) setBrandVars(vars);
            return;
          }
        } catch {
          // Try the next scheme.
        }
      }
      if (!cancelled) setBrandVars(null);
    }
    void loadTheme();
    return () => {
      cancelled = true;
    };
  }, [campaign?.brandVars, hasInlineTheme, tenantSlug]);

  const fetchClaimStatus = useCallback(
    async (token: string) => {
      const url = claimEndpointFor(token);
      if (!url) return;
      setClaimLoading(true);
      setClaimErr(null);
      try {
        const res = await fetch(url);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setClaimErr(
            (json as ApiError).message ||
              "We couldn't find that rebate status link.",
          );
          setClaimStatus(null);
        } else {
          setClaimStatus((json as { claim?: ClaimStatus }).claim ?? null);
          setClaimErr(null);
        }
      } catch {
        setClaimErr(
          "We couldn't refresh your rebate status. Check your connection and try again.",
        );
      } finally {
        setClaimLoading(false);
      }
    },
    [claimEndpointFor],
  );

  useEffect(() => {
    if (!claimToken) return;
    void fetchClaimStatus(claimToken);
  }, [claimToken, fetchClaimStatus]);

  const syncClaimUrlParam = useCallback((token: string | null) => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (token) {
        url.searchParams.set("claim", token);
      } else {
        url.searchParams.delete("claim");
      }
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API restrictions in embedded webviews.
    }
  }, []);

  const resetForNewReceipt = useCallback(() => {
    setDone(false);
    setClaimToken("");
    setClaimStatus(null);
    setClaimErr(null);
    setSubmitErr(null);
    setPrecheckInfo(null);
    setPrecheckAutoFilled(false);
    touchedFieldsRef.current.clear();
    setFile(null);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setStoreName("");
    setPurchaseDate("");
    setAmount("");
    setProduct("");
    setDetailsOpen(false);
    syncClaimUrlParam(null);
  }, [syncClaimUrlParam]);

  // Transcode HEIC → JPEG + downscale for LTE, build preview, then fire a
  // non-blocking receipt pre-check to auto-fill untouched fields immediately.
  const onPickFile = useCallback(
    (rawFile: File | null) => {
      const gen = ++pickGenRef.current;
      setSubmitErr(null);
      setPrecheckInfo(null);
      setPrecheckAutoFilled(false);
      if (!rawFile) {
        setPreparing(false);
        setPrechecking(false);
        setFile(null);
        setPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        return;
      }
      setPreparing(true);
      void (async () => {
        const prepared = await prepareImageForUpload(
          rawFile,
          RECEIPT_UPLOAD_PREP,
        );
        if (pickGenRef.current !== gen) return;
        setFile(prepared);
        setPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(prepared);
        });
        setPreparing(false);

        if (!precheckEndpoint) return;
        setPrechecking(true);
        try {
          const form = new FormData();
          form.append("image", prepared);
          const res = await fetch(precheckEndpoint, {
            method: "POST",
            body: form,
          });
          if (pickGenRef.current !== gen) return;
          if (!res.ok) return;
          const json = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            precheck?: PrecheckResult;
          };
          if (pickGenRef.current !== gen || !json.ok || !json.precheck) return;
          const pc = json.precheck;
          setPrecheckInfo(pc);
          let filledAny = false;
          if (pc.storeName && !touchedFieldsRef.current.has("storeName")) {
            setStoreName(pc.storeName);
            filledAny = true;
          }
          if (
            pc.purchaseDate &&
            !touchedFieldsRef.current.has("purchaseDate")
          ) {
            setPurchaseDate(pc.purchaseDate);
            filledAny = true;
          }
          if (pc.amount && !touchedFieldsRef.current.has("amount")) {
            setAmount(pc.amount);
            filledAny = true;
          }
          if (pc.matchedProduct && !touchedFieldsRef.current.has("product")) {
            setProduct(pc.matchedProduct);
            filledAny = true;
          }
          setPrecheckAutoFilled(filledAny);
          const lowConfidence =
            pc.status === "needs_eyes" ||
            pc.status === "low_confidence" ||
            (typeof pc.confidence === "number" &&
              Number.isFinite(pc.confidence) &&
              pc.confidence < 0.7);
          if (lowConfidence) {
            setDetailsOpen(true);
          }
        } catch {
          // Advisory only — never block submission if precheck fails on weak LTE.
        } finally {
          if (pickGenRef.current === gen) {
            setPrechecking(false);
          }
        }
      })();
    },
    [precheckEndpoint],
  );
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const submit = useCallback(async () => {
    if (submitting) return;
    const focusById = (id: string) => {
      if (typeof document === "undefined") return;
      const el = document.getElementById(id);
      if (!el) return;
      if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      const focusable = el.matches("input, select, textarea, button")
        ? el
        : el.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled])");
      focusable?.focus({ preventScroll: true });
    };
    if (preparing) {
      setSubmitErr("Still preparing your receipt photo — one moment.");
      focusById("campaign-receipt-photo-section");
      return;
    }
    if (!file) {
      setSubmitErr(errorCopy("image_required"));
      focusById("campaign-receipt-photo-section");
      return;
    }
    if (!payoutHandle.trim()) {
      setSubmitErr(
        payoutMethod === "venmo"
          ? "Please enter your Venmo @handle so we can pay you."
          : "Please enter your PayPal email so we can pay you.",
      );
      focusById("campaign-payout-handle");
      return;
    }
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("payoutMethod", payoutMethod);
      form.append("payoutHandle", payoutHandle.trim());
      if (attributionParams.eventToken) {
        form.append("eventToken", attributionParams.eventToken);
      } else if (attributionParams.eventId) {
        form.append("eventId", attributionParams.eventId);
      }
      if (consumerName.trim()) form.append("consumerName", consumerName.trim());
      if (consumerEmail.trim())
        form.append("consumerEmail", consumerEmail.trim());
      if (consumerPhone.trim())
        form.append("consumerPhone", consumerPhone.trim());
      if (storeName.trim()) form.append("storeName", storeName.trim());
      if (purchaseDate.trim()) form.append("purchaseDate", purchaseDate.trim());
      if (amount.trim()) form.append("amount", amount.trim());
      if (product.trim()) form.append("product", product.trim());

      // NOTE: do not set Content-Type — the browser sets the multipart
      // boundary header automatically for a FormData body.
      const res = await fetch(submitEndpoint, { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = (json as ApiError).error || "upload_failed";
        setSubmitErr(errorCopy(code, (json as ApiError).message));
      } else if ((json as { ok?: boolean }).ok) {
        const resp = json as {
          ok: true;
          claimToken?: string;
          receiptCode?: string;
        };
        if (resp.claimToken) {
          setClaimToken(resp.claimToken);
          syncClaimUrlParam(resp.claimToken);
          setClaimStatus({
            receiptCode: resp.receiptCode,
            stage: "received",
            status: "pending",
            rewardLabel:
              campaign?.rewardLabel || formatReward(campaign?.rewardAmount),
            payoutMethod,
            maskedHandle: payoutHandle.trim(),
            submittedAt: new Date().toISOString(),
          });
        }
        setDone(true);
      } else {
        setSubmitErr(errorCopy("upload_failed"));
      }
    } catch {
      setSubmitErr(
        "We couldn't reach the server. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    submitting,
    preparing,
    file,
    payoutMethod,
    payoutHandle,
    attributionParams,
    submitEndpoint,
    consumerName,
    consumerEmail,
    consumerPhone,
    storeName,
    purchaseDate,
    amount,
    product,
    campaign?.rewardAmount,
    campaign?.rewardLabel,
    syncClaimUrlParam,
  ]);

  const accentBg = safeButtonAccent(brandVars?.["--color-primary"] ?? "#14160f");
  const accentInk = inkOnAccent(accentBg);

  // ── render ────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <Shell>
        <div
          aria-busy="true"
          aria-label="Loading rebate"
          className="space-y-5"
        >
          <div className="space-y-2.5">
            <div className="skeleton-block h-3 w-28 rounded" />
            <div className="skeleton-block h-7 w-3/4 rounded-md" />
            <div className="skeleton-block h-4 w-full rounded" />
            <div className="skeleton-block h-6 w-36 rounded-md" />
          </div>
          <div className="skeleton-block h-44 w-full rounded-xl" />
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div className="skeleton-block h-10 rounded-lg" />
              <div className="skeleton-block h-10 rounded-lg" />
            </div>
            <div className="skeleton-block h-11 w-full rounded-lg" />
          </div>
          <div className="skeleton-block h-12 w-full rounded-lg" />
        </div>
      </Shell>
    );
  }

  if (loadErr) {
    return (
      <PublicDeadLink
        eyebrow="Consumer Rebate"
        title="This rebate isn't available"
        message={loadErr.message}
      />
    );
  }

  if (done) {
    const stage = claimStatus?.stage ?? "received";
    const isRejected = stage === "rejected";
    const stepIndex =
      stage === "paid" ? 2 : stage === "validated" ? 1 : 0;
    const steps = [
      {
        label: "Receipt received",
        detail: claimStatus?.submittedAt
          ? formatShortDateTime(claimStatus.submittedAt)
          : "Just now",
      },
      {
        label: "Purchase verified",
        detail:
          stepIndex >= 1
            ? claimStatus?.reviewedAt
              ? formatShortDateTime(claimStatus.reviewedAt)
              : "Approved"
            : "Usually within 1–2 business days",
      },
      {
        label: "Rebate sent",
        detail:
          stepIndex >= 2
            ? claimStatus?.paidAt
              ? formatShortDateTime(claimStatus.paidAt)
              : "Sent"
            : claimStatus?.rewardLabel
              ? `${claimStatus.rewardLabel} via ${
                  (claimStatus.payoutMethod || payoutMethod) === "venmo"
                    ? "Venmo"
                    : "PayPal"
                }`
              : "Pending verification",
      },
    ];

    const copyStatusLink = async () => {
      if (typeof window === "undefined") return;
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopiedStatusLink(true);
        window.setTimeout(() => setCopiedStatusLink(false), 2000);
      } catch {
        // Ignore clipboard denial.
      }
    };

    return (
      <Shell
        logoUrl={resolvedLogoUrl}
        brand={campaign?.brandName}
        heroImageUrl={campaign?.heroImage}
      >
        {!isRejected && !claimErr ? (
          <SparkIllustration
            kind="rebate-reward"
            size="md"
            className="mx-auto mb-4"
          />
        ) : null}
        <div className="flex items-center justify-between gap-2 mb-2">
          <p
            className="mono text-[10px] font-semibold uppercase tracking-[0.18em]"
            style={{
              color: isRejected ? "#a8340f" : "#2b4c08",
            }}
          >
            {isRejected
              ? "Action needed"
              : stage === "paid"
                ? "Rebate paid"
                : stage === "validated"
                  ? "Purchase verified"
                  : "Receipt received"}
          </p>
          {claimStatus?.receiptCode && (
            <span
              className="mono text-[11px] font-semibold px-2 py-0.5 rounded"
              style={{
                background: "#f2f3ec",
                color: "#4a4e42",
              }}
            >
              {claimStatus.receiptCode}
            </span>
          )}
        </div>

        <h1
          className="display text-2xl font-bold mb-2"
          style={{ letterSpacing: "-0.025em" }}
        >
          {isRejected
            ? "We couldn't verify this receipt."
            : stage === "paid"
              ? "Your rebate has been sent!"
              : stage === "validated"
                ? "Verified — payout is on the way."
                : "Thanks — you're all set."}
        </h1>

        {claimErr ? (
          <div
            className="rounded-xl p-3 text-sm mb-4"
            style={{
              background: "rgba(210, 72, 27, 0.08)",
              border: "1px solid rgba(210, 72, 27, 0.25)",
              color: "#a8340f",
            }}
          >
            {claimErr}
          </div>
        ) : isRejected ? (
          <div
            className="rounded-xl p-3.5 text-sm mb-4"
            style={{
              background: "rgba(210, 72, 27, 0.08)",
              border: "1px solid rgba(210, 72, 27, 0.25)",
              color: "#a8340f",
            }}
          >
            <p className="font-semibold mb-1">Review note</p>
            <p>
              {claimStatus?.reviewNote ||
                "Please upload a clearer photo showing the store, date, and eligible product."}
            </p>
          </div>
        ) : (
          <p className="text-sm mb-5" style={{ opacity: 0.78 }}>
            {stage === "paid"
              ? `We sent ${claimStatus?.rewardLabel || "your rebate"}`
              : "We've got your receipt. Once verified, we'll send your reward"}
            {claimStatus?.maskedHandle || payoutHandle.trim()
              ? ` to ${claimStatus?.maskedHandle || payoutHandle.trim()} via ${
                  (claimStatus?.payoutMethod || payoutMethod) === "venmo"
                    ? "Venmo"
                    : "PayPal"
                }`
              : ""}
            . Bookmark this page to check your status anytime.
          </p>
        )}

        {!isRejected && !claimErr && (
          <ol
            data-testid="claim-status-tracker"
            className="space-y-3 mb-5 rounded-xl p-4"
            style={{
              background: "#f6f6f2",
              border: "1px solid #e4e5dd",
            }}
          >
            {steps.map((st, idx) => {
              const complete = idx <= stepIndex;
              return (
                <li key={st.label} className="flex items-start gap-3">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5"
                    style={
                      complete
                        ? {
                            background: accentBg,
                            color: accentInk,
                          }
                        : {
                            background: "#ffffff",
                            color: "#858a7c",
                            border: "1px solid #cfd2c7",
                          }
                    }
                  >
                    {complete ? "✓" : idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p
                      className="text-sm font-semibold leading-tight"
                      style={{
                        color: complete ? "#14160f" : "rgba(20, 22, 15, 0.56)",
                      }}
                    >
                      {st.label}
                    </p>
                    <p
                      className="text-xs mt-0.5"
                      style={{ color: "rgba(20, 22, 15, 0.6)" }}
                    >
                      {st.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {claimToken && (
            <>
              <button
                type="button"
                onClick={() => void fetchClaimStatus(claimToken)}
                disabled={claimLoading}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  background: "#ffffff",
                  border: "1px solid #dcddd5",
                  color: "#14160f",
                  opacity: claimLoading ? 0.6 : 1,
                }}
              >
                {claimLoading ? "Refreshing…" : "Refresh status"}
              </button>
              <button
                type="button"
                onClick={() => void copyStatusLink()}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  background: "#ffffff",
                  border: "1px solid #dcddd5",
                  color: "#14160f",
                }}
              >
                {copiedStatusLink ? "Status link copied ✓" : "Copy status link"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={resetForNewReceipt}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={
              isRejected
                ? {
                    background: accentBg,
                    color: accentInk,
                  }
                : {
                    background: "transparent",
                    border: "1px solid #dcddd5",
                    color: "#4a4e42",
                  }
            }
          >
            {isRejected ? "Upload a clearer photo →" : "Submit another receipt"}
          </button>
        </div>
      </Shell>
    );
  }

  const brand = campaign?.brandName;
  const reward = campaign?.rewardLabel || formatReward(campaign?.rewardAmount);
  const headline =
    campaign?.headline?.trim() ||
    (reward
      ? `Get ${reward} back`
      : campaign?.name
        ? campaign.name
        : "Upload your receipt");
  const description = rebateDescription(slug, campaign?.description);

  const scannedSummaryParts = [storeName.trim(), amount.trim(), purchaseDate.trim()]
    .filter(Boolean);
  const hasAnyOptionalDetail = Boolean(
    storeName.trim() ||
      purchaseDate.trim() ||
      amount.trim() ||
      product.trim() ||
      consumerName.trim() ||
      consumerEmail.trim() ||
      consumerPhone.trim(),
  );

  return (
    <Shell
      logoUrl={resolvedLogoUrl}
      brand={brand}
      heroImageUrl={campaign?.heroImage}
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex-1">
          <p
            className="mono text-[10px] font-semibold uppercase tracking-[0.18em] mb-1"
            style={{
              color: "#5c6154",
            }}
          >
            {brand ? `${brand} · ` : ""}REBATE
          </p>
          <h1
            className="display text-2xl font-bold mb-1"
            style={{ letterSpacing: "-0.025em", color: "#14160f" }}
          >
            {headline}
          </h1>
          {description && (
            <p className="text-sm mb-2 leading-relaxed" style={{ color: "#4a4e42" }}>
              {description}
            </p>
          )}

          {reward && (
            <div
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold tab-num"
              style={{
                background: accentBg,
                color: accentInk,
              }}
            >
              {reward} reward
              {campaign?.product ? ` on ${campaign.product}` : ""}
            </div>
          )}
        </div>

        {campaign?.productImage && (
          <img
            src={campaign.productImage}
            alt={campaign?.product || "Product"}
            className="w-20 h-20 rounded-xl object-contain flex-shrink-0 p-1"
            style={{
              background: "#ffffff",
              border: "1px solid #dcddd5",
            }}
          />
        )}
      </div>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4 mt-2"
      >
        {/* Photo picker — library first (no capture), camera second. */}
        <div id="campaign-receipt-photo-section" className="scroll-mt-20">
          <label htmlFor="campaign-receipt-library-input" className={LABEL_CLS}>Receipt photo</label>
          {preparing ? (
            <div
              role="status"
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl py-10"
              style={{ border: "1px solid #dcddd5", background: "#f6f6f2" }}
            >
              <span className="text-sm font-semibold" style={{ color: "#14160f" }}>
                Preparing receipt photo…
              </span>
              <span className="mono text-[10px]" style={{ letterSpacing: "0.14em", color: "rgba(20, 22, 15, 0.54)" }}>
                OPTIMIZING FOR FAST UPLOAD
              </span>
            </div>
          ) : preview ? (
            <div
              className="rounded-xl overflow-hidden"
              style={{ border: "1px solid #dcddd5", background: "#f6f6f2" }}
            >
              <img
                src={preview}
                alt="Receipt preview"
                className="w-full h-auto object-contain max-h-80"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <label
                className="flex flex-col items-center justify-center gap-2 rounded-xl py-7 px-4 cursor-pointer text-center"
                style={{ border: "2px dashed #c8cac0", background: "#fafaf7" }}
              >
                <SparkIllustration kind="receipts" size="md" className="mx-auto mb-1" />
                <span className="text-sm font-semibold" style={{ color: "#14160f" }}>
                  Choose from photo library
                </span>
                <span className="mono text-[10px]" style={{ letterSpacing: "0.14em", color: "rgba(20, 22, 15, 0.54)" }}>
                  JPG · PNG · HEIC
                </span>
                <input
                  id="campaign-receipt-library-input"
                  type="file"
                  accept="image/*,.heic,.heif"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] ?? null;
                    e.currentTarget.value = "";
                    onPickFile(picked);
                  }}
                />
              </label>
              <label
                className="flex items-center justify-center min-h-[44px] rounded-lg py-2.5 cursor-pointer text-sm font-semibold"
                style={{ border: "1px solid #dcddd5", background: "#ffffff", color: "#14160f" }}
              >
                Take photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] ?? null;
                    e.currentTarget.value = "";
                    onPickFile(picked);
                  }}
                />
              </label>
            </div>
          )}
          {preview && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onPickFile(null)}
                className="min-h-[44px] inline-flex items-center text-sm underline cursor-pointer"
                style={{ color: "rgba(20, 22, 15, 0.72)" }}
              >
                Choose a different photo
              </button>
              {prechecking ? (
                <span
                  role="status"
                  className="mono text-[10px] uppercase tracking-[0.12em] px-2 py-1 rounded-md"
                  style={{ background: "#f0f1ea", color: "#4a4e42" }}
                >
                  Reading receipt details…
                </span>
              ) : precheckAutoFilled ? (
                <span
                  role="status"
                  className="mono text-[10px] uppercase tracking-[0.12em] px-2 py-1 rounded-md font-semibold"
                  style={{
                    background: "rgba(43, 76, 8, 0.1)",
                    color: "#2b4c08",
                  }}
                >
                  ✓ Auto-filled from receipt
                </span>
              ) : null}
            </div>
          )}
          {!prechecking && precheckInfo?.status === "needs_eyes" && (
            <div
              role="status"
              className="mt-2 rounded-lg px-3 py-2 text-xs leading-relaxed"
              style={{
                background: "rgba(217, 119, 6, 0.09)",
                border: "1px solid rgba(217, 119, 6, 0.28)",
                color: "#92400e",
              }}
            >
              Quick tip: double-check the store, date, and amount below — or
              retake in brighter lighting so we can approve faster.
            </div>
          )}
        </div>

        {/* Payout method + handle — required, this is how the consumer gets paid. */}
        <div>
          <label className={LABEL_CLS}>How should we pay you?</label>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {(
              [
                { id: "paypal", label: "PayPal" },
                { id: "venmo", label: "Venmo" },
              ] as const
            ).map((opt) => {
              const active = payoutMethod === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPayoutMethod(opt.id)}
                  aria-pressed={active}
                  className="min-h-[44px] py-2.5 px-3 rounded-lg text-sm font-semibold cursor-pointer transition"
                  style={
                    active
                      ? {
                          background: accentBg,
                          color: accentInk,
                          border: `1px solid ${accentBg}`,
                        }
                      : {
                          background: "#ffffff",
                          color: "#14160f",
                          border: "1px solid #dcddd5",
                        }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <Field
            htmlFor="campaign-payout-handle"
            label={payoutMethod === "venmo" ? "Venmo @handle" : "PayPal email"}
          >
            <input
              id="campaign-payout-handle"
              type={payoutMethod === "venmo" ? "text" : "email"}
              value={payoutHandle}
              onChange={(e) => setPayoutHandle(e.target.value)}
              placeholder={payoutMethod === "venmo" ? "@your-venmo" : "you@email.com"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={CONTROL_CLS}
            />
            <p className="text-xs mt-1" style={{ opacity: 0.6 }}>
              We'll send your reward here once your receipt is verified.
            </p>
          </Field>
        </div>

        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: "#fafaf7",
            border: "1px solid #e4e5dd",
          }}
        >
          <button
            type="button"
            aria-expanded={detailsOpen}
            aria-controls="campaign-optional-details"
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
            style={{ background: "transparent", color: "#14160f" }}
          >
            <div className="min-w-0">
              <span className="block text-sm font-semibold">
                {precheckAutoFilled || hasAnyOptionalDetail
                  ? "Edit scanned details"
                  : "Add optional details"}
              </span>
              <span
                className="block text-xs mt-0.5 truncate"
                style={{ color: "#5c6154" }}
              >
                {scannedSummaryParts.length > 0
                  ? scannedSummaryParts.join(" · ")
                  : "Store, date, amount, product & contact (optional)"}
              </span>
            </div>
            <ChevronDown
              size={16}
              strokeWidth={2}
              aria-hidden
              className="shrink-0 transition-transform"
              style={{
                color: "#5c6154",
                transform: detailsOpen ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </button>

          {detailsOpen ? (
            <div
              id="campaign-optional-details"
              className="px-4 pb-4 pt-3 space-y-4"
              style={{
                background: "#ffffff",
                borderTop: "1px solid #e4e5dd",
              }}
            >
              <TextField
                label="Store"
                value={storeName}
                onChange={(v) => {
                  touchedFieldsRef.current.add("storeName");
                  setStoreName(v);
                }}
                placeholder="Where did you buy it?"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field htmlFor="campaign-purchase-date" label="Purchase date">
                  <input
                    id="campaign-purchase-date"
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => {
                      touchedFieldsRef.current.add("purchaseDate");
                      setPurchaseDate(e.target.value);
                    }}
                    className={CONTROL_CLS}
                  />
                </Field>
                <TextField
                  id="campaign-amount"
                  label="Amount"
                  value={amount}
                  onChange={(v) => {
                    touchedFieldsRef.current.add("amount");
                    setAmount(v);
                  }}
                  placeholder="$0.00"
                  inputMode="decimal"
                />
              </div>
              <TextField
                label="Product"
                value={product}
                onChange={(v) => {
                  touchedFieldsRef.current.add("product");
                  setProduct(v);
                }}
                placeholder="What did you buy?"
              />

              <div className="pt-3" style={{ borderTop: "1px solid #ecece6" }}>
                <p className={LABEL_CLS + " mt-1 mb-2"}>Your details (optional)</p>
                <div className="space-y-3">
                  <TextField
                    label="Name"
                    value={consumerName}
                    onChange={setConsumerName}
                    placeholder="Your name"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field htmlFor="campaign-consumer-email" label="Email">
                      <input
                        id="campaign-consumer-email"
                        type="email"
                        value={consumerEmail}
                        onChange={(e) => setConsumerEmail(e.target.value)}
                        placeholder="you@email.com"
                        className={CONTROL_CLS}
                      />
                    </Field>
                    <Field htmlFor="campaign-consumer-phone" label="Phone">
                      <input
                        id="campaign-consumer-phone"
                        type="tel"
                        value={consumerPhone}
                        onChange={(e) => setConsumerPhone(e.target.value)}
                        placeholder="(555) 555-5555"
                        className={CONTROL_CLS}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {submitErr && (
          <div
            role="alert"
            className="rounded-xl p-3 text-sm font-medium"
            style={{
              background: "rgba(210, 72, 27, 0.08)",
              border: "1px solid rgba(210, 72, 27, 0.28)",
              color: "#a8340f",
            }}
          >
            {submitErr}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] px-5 py-3 rounded-lg text-sm font-semibold transition cursor-pointer"
          style={{
            background: accentBg,
            color: accentInk,
            opacity: submitting ? 0.5 : preparing || !file || !payoutHandle.trim() ? 0.84 : 1,
          }}
        >
          {preparing
            ? "Preparing photo…"
            : submitting
              ? "Submitting…"
              : reward
                ? `Claim ${reward} →`
                : "Submit receipt →"}
        </button>
      </form>
    </Shell>
  );
};

const GIRLBEER_REBATE_COPY =
  "Bought Girl Beer? Photograph your receipt and submit it here. Once we verify the purchase, we'll send your rebate to the PayPal email you enter.";

function rebateDescription(
  slug: string | undefined,
  raw: string | null | undefined,
): string {
  const text = (raw || "").trim();
  if (slug === "girlbeer" && (!text || /connor/i.test(text))) {
    return GIRLBEER_REBATE_COPY;
  }
  return text;
}

function formatShortDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

// Fallback reward label when the backend doesn't send a preformatted one.
// rewardAmount arrives as a numeric string like "5.00".
function formatReward(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("$")) return trimmed;
  const n = Number(trimmed);
  if (Number.isFinite(n)) {
    return `$${n.toFixed(2)}`;
  }
  return trimmed;
}

const LABEL_CLS =
  "block mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#4a4e42] mb-1.5";
const CONTROL_CLS =
  "w-full rounded-lg border border-[#dcddd5] bg-white px-3 py-2.5 text-base text-[#14160f] focus:outline-none focus:border-[#14160f]";

const Field: React.FC<{
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}> = ({ label, htmlFor, children }) => (
  <div>
    <label htmlFor={htmlFor} className={LABEL_CLS}>
      {label}
    </label>
    {children}
  </div>
);

const TextField: React.FC<{
  id?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}> = ({ id, label, value, onChange, placeholder, inputMode }) => {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <Field htmlFor={fieldId} label={label}>
      <input
        id={fieldId}
        type="text"
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={CONTROL_CLS}
      />
    </Field>
  );
};

const Shell: React.FC<{
  children: React.ReactNode;
  logoUrl?: string | null;
  brand?: string;
  heroImageUrl?: string | null;
}> = ({ children, logoUrl, brand, heroImageUrl }) => (
  <div
    data-theme="light"
    data-spark-mode="light"
    className="min-h-dvh"
    style={{
      ["--spark-bg" as string]: "#fafaf7",
      ["--spark-surface" as string]: "#ffffff",
      ["--spark-surface-2" as string]: "#f4f4ee",
      ["--spark-ink" as string]: "#14160f",
      ["--spark-text" as string]: "#14160f",
      ["--spark-text-secondary" as string]: "#4a4e42",
      ["--spark-text-meta" as string]: "#5c6154",
      ["--spark-border" as string]: "#dcddd5",
      background: "#fafaf7",
      color: "#14160f",
      colorScheme: "light",
      paddingBottom: "env(safe-area-inset-bottom, 0px)",
    }}
  >
    <div className="max-w-xl mx-auto px-5 py-10">
      {heroImageUrl && (
        <img
          src={heroImageUrl}
          alt=""
          className="w-full h-40 sm:h-52 object-cover rounded-xl mb-6"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <div className="mb-6 flex items-center justify-between gap-3">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={brand || "Brand logo"}
            className="h-9 w-auto object-contain"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : (
          <p
            className="mono text-[11px] uppercase tracking-[0.2em] font-semibold"
            style={{ color: "#4a4e42" }}
          >
            {brand || ""}
          </p>
        )}
      </div>
      <div
        className="rounded-xl p-6 sm:p-8"
        style={{
          background: "#ffffff",
          border: "1px solid #dcddd5",
          color: "#14160f",
        }}
      >
        {children}
      </div>
      <p
        className="mt-6 text-xs text-center"
        style={{
          color: "#5c6154",
        }}
      >
        <a
          href="https://www.igniteproductions.co/"
          style={{ color: "inherit", textDecoration: "none" }}
        >
          Spark by Ignite
        </a>
        {" · "}
        We'll only use this to verify your purchase and send your reward.
      </p>
    </div>
  </div>
);

export default CampaignUpload;
