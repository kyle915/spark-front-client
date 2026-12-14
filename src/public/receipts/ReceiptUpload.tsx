import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { ChevronDown } from "lucide-react";
import PublicDeadLink from "@/public/PublicDeadLink";
import { SparkIllustration } from "@/shared/SparkIllustration";
import {
  RECEIPT_UPLOAD_PREP,
  prepareImageForUpload,
} from "@/utils/compressImageForUpload";

/**
 * Public, no-auth consumer receipt upload page.
 *
 * Reached at /receipt-upload/:token where :token is minted by the admin
 * Receipts page (eventReceiptUploadLink). The token is the auth — this
 * page never touches Relay or the JWT stack. It hits two plain REST
 * endpoints on the backend:
 *
 *   GET  {API_ORIGIN}/api/public/receipts/:token         -> event info
 *   POST {API_ORIGIN}/api/public/receipts/:token/submit  -> multipart upload
 *
 * Mobile-first: library picker (no capture) plus optional camera take.
 * Putting capture on the only file input opens camera-only on iOS.
 */

type EventInfo = {
  eventName?: string;
  brandName?: string;
  product?: string;
  address?: string;
};

type ApiError = {
  error: string;
  message: string;
};

// Derive the API base from the GraphQL endpoint env var (scheme + host).
// Vite inlines import.meta.env at build time, so VITE_GRAPHQL_ENDPOINT
// like https://host/api/vNNN/graphql/clients yields https://host here.
// Mirrors src/public/approve/PublicApprove.tsx so we never wire a second
// env var for one REST base.
function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

// Friendly copy for the documented backend error codes. Falls back to
// the server message (or a generic line) for anything unmapped.
function errorCopy(code: string, serverMessage?: string): string {
  switch (code) {
    case "image_required":
      return "Please attach a photo of your receipt before submitting.";
    case "bad_image":
      return "We couldn't read that image. Try retaking the photo.";
    case "too_large":
      return "That photo is too large. Try a smaller image or lower resolution.";
    case "unsupported_type":
      return "That file type isn't supported. Please upload a JPG or PNG photo.";
    case "upload_failed":
      return "Something went wrong saving your receipt. Please try again in a moment.";
    case "expired":
      return "This upload link has expired. Please ask for a new one.";
    case "invalid":
      return "This upload link isn't valid.";
    case "not_found":
      return "We couldn't find this upload link.";
    default:
      return serverMessage || "Something went wrong. Please try again.";
  }
}

const ReceiptUpload: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  const origin = useMemo(apiOrigin, []);
  const infoEndpoint = token
    ? `${origin}/api/public/receipts/${encodeURIComponent(token)}`
    : "";
  const submitEndpoint = token
    ? `${origin}/api/public/receipts/${encodeURIComponent(token)}/submit`
    : "";

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);

  // Form state.
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const pickGenRef = useRef(0);
  const [storeName, setStoreName] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [amount, setAmount] = useState("");
  const [product, setProduct] = useState("");
  const [consumerName, setConsumerName] = useState("");
  const [consumerEmail, setConsumerEmail] = useState("");
  const [consumerPhone, setConsumerPhone] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Load event details on mount.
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
          setLoadErr({ error: code, message: errorCopy(code, (json as ApiError).message) });
          setEvent(null);
        } else {
          setEvent((json as { event?: EventInfo }).event ?? {});
          setLoadErr(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadErr({
          error: "network",
          message: "We couldn't reach the server. Check your connection and try again.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [infoEndpoint]);

  // Transcode HEIC → JPEG + downscale for LTE, then build/revoke preview URL.
  const onPickFile = useCallback((rawFile: File | null) => {
    const gen = ++pickGenRef.current;
    setSubmitErr(null);
    if (!rawFile) {
      setPreparing(false);
      setFile(null);
      setPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    setPreparing(true);
    void (async () => {
      const prepared = await prepareImageForUpload(rawFile, RECEIPT_UPLOAD_PREP);
      if (pickGenRef.current !== gen) return;
      setFile(prepared);
      setPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(prepared);
      });
      setPreparing(false);
    })();
  }, []);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const submit = useCallback(async () => {
    if (submitting) return;
    const focusPhotoSection = () => {
      if (typeof document === "undefined") return;
      const el = document.getElementById("receipt-photo-section");
      if (!el) return;
      if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      el.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
    };
    if (preparing) {
      setSubmitErr("Still preparing your receipt photo — one moment.");
      focusPhotoSection();
      return;
    }
    if (!file) {
      setSubmitErr(errorCopy("image_required"));
      focusPhotoSection();
      return;
    }
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const form = new FormData();
      form.append("image", file);
      if (consumerName.trim()) form.append("consumerName", consumerName.trim());
      if (consumerEmail.trim()) form.append("consumerEmail", consumerEmail.trim());
      if (consumerPhone.trim()) form.append("consumerPhone", consumerPhone.trim());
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
        setDone(true);
      } else {
        setSubmitErr(errorCopy("upload_failed"));
      }
    } catch {
      setSubmitErr("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }, [
    submitting,
    preparing,
    file,
    submitEndpoint,
    consumerName,
    consumerEmail,
    consumerPhone,
    storeName,
    purchaseDate,
    amount,
    product,
  ]);

  // ── render ────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <Shell>
        <div
          aria-busy="true"
          aria-label="Loading receipt upload"
          className="space-y-5"
        >
          <div className="space-y-2.5">
            <div className="skeleton-block h-3 w-32 rounded" />
            <div className="skeleton-block h-7 w-4/5 rounded-md" />
            <div className="skeleton-block h-4 w-2/3 rounded" />
          </div>
          <div className="skeleton-block h-44 w-full rounded-xl" />
          <div className="skeleton-block h-12 w-full rounded-lg" />
          <div className="skeleton-block h-12 w-full rounded-lg" />
        </div>
      </Shell>
    );
  }

  if (loadErr) {
    return (
      <PublicDeadLink
        eyebrow="Receipt Upload"
        title={
          loadErr.error === "expired"
            ? "This link has expired"
            : "We couldn't open this link"
        }
        message={loadErr.message}
      />
    );
  }

  if (done) {
    return (
      <Shell>
        <SparkIllustration
          kind="rebate-reward"
          size="md"
          className="mx-auto mb-4"
        />
        <p className="text-xs font-medium mb-2" style={{ color: "#2b4c08" }}>
          Receipt received
        </p>
        <h1 className="display text-2xl font-bold mb-3" style={{ letterSpacing: "-0.025em", color: "#14160f" }}>
          Thanks — your receipt was submitted.
        </h1>
        <p className="text-sm" style={{ color: "rgba(20, 22, 15, 0.74)" }}>
          We've got it. You can safely close this tab.
        </p>
      </Shell>
    );
  }

  const product_ = event?.product;
  const eventName = event?.eventName;
  const brand = event?.brandName;
  const headline =
    product_ && eventName
      ? `Upload your receipt for ${product_} at ${eventName}`
      : eventName
        ? `Upload your receipt for ${eventName}`
        : "Upload your receipt";

  return (
    <Shell>
      <p className="text-xs font-medium mb-1" style={{ color: "rgba(20, 22, 15, 0.58)" }}>
        {brand ? `${brand} · ` : ""}Receipt upload
      </p>
      <h1 className="display text-2xl font-bold mb-1" style={{ letterSpacing: "-0.025em", color: "#14160f" }}>
        {headline}
      </h1>
      {event?.address && (
        <p className="text-sm mb-5" style={{ color: "rgba(20, 22, 15, 0.72)" }}>{event.address}</p>
      )}

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4 mt-4"
      >
        {/* Photo picker — library first (no capture), camera second.
            capture on the only input opens camera-only on iOS. */}
        <div id="receipt-photo-section" className="scroll-mt-20">
          <label htmlFor="receipt-library-input" className={LABEL_CLS}>Receipt photo</label>
          {preparing ? (
            <div
              role="status"
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl py-10"
              style={{ border: "1px solid #dcddd5", background: "#f6f6f2" }}
            >
              <span className="text-sm font-semibold" style={{ color: "#14160f" }}>
                Preparing receipt photo…
              </span>
              <span className="text-xs font-medium" style={{ color: "rgba(20, 22, 15, 0.58)" }}>
                Optimizing for fast upload
              </span>
            </div>
          ) : preview ? (
            <div
              className="rounded-xl overflow-hidden"
              style={{ border: "1px solid #dcddd5", background: "#f6f6f2" }}
            >
              <img src={preview} alt="Receipt preview" className="w-full h-auto object-contain max-h-80" />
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
                <span className="text-xs font-medium" style={{ color: "rgba(20, 22, 15, 0.58)" }}>
                  JPG, PNG, or HEIC
                </span>
                <input
                  id="receipt-library-input"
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
            <button
              type="button"
              onClick={() => onPickFile(null)}
              className="mt-2 min-h-[44px] inline-flex items-center text-sm underline cursor-pointer"
              style={{ color: "rgba(20, 22, 15, 0.72)" }}
            >
              Choose a different photo
            </button>
          )}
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
            aria-controls="receipt-optional-details"
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
            style={{ background: "transparent", color: "#14160f" }}
          >
            <div className="min-w-0">
              <span className="block text-sm font-semibold">
                Add optional details
              </span>
              <span
                className="block text-xs mt-0.5 truncate"
                style={{ color: "#5c6154" }}
              >
                Store, date, amount, product &amp; contact (optional)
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
              id="receipt-optional-details"
              className="px-4 pb-4 pt-3 space-y-4"
              style={{
                background: "#ffffff",
                borderTop: "1px solid #e4e5dd",
              }}
            >
              <TextField label="Store" value={storeName} onChange={setStoreName} placeholder="Where did you buy it?" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field htmlFor="receipt-purchase-date" label="Purchase date">
                  <input
                    id="receipt-purchase-date"
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className={CONTROL_CLS}
                  />
                </Field>
                <TextField
                  id="receipt-amount"
                  label="Amount"
                  value={amount}
                  onChange={setAmount}
                  placeholder="$0.00"
                  inputMode="decimal"
                />
              </div>
              <TextField label="Product" value={product} onChange={setProduct} placeholder="What did you buy?" />

              <div className="pt-3" style={{ borderTop: "1px solid #ecece6" }}>
                <p className={LABEL_CLS + " mt-1 mb-2"}>Your details (optional)</p>
                <div className="space-y-3">
                  <TextField label="Name" value={consumerName} onChange={setConsumerName} placeholder="Your name" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field htmlFor="receipt-consumer-email" label="Email">
                      <input
                        id="receipt-consumer-email"
                        type="email"
                        value={consumerEmail}
                        onChange={(e) => setConsumerEmail(e.target.value)}
                        placeholder="you@email.com"
                        className={CONTROL_CLS}
                      />
                    </Field>
                    <Field htmlFor="receipt-consumer-phone" label="Phone">
                      <input
                        id="receipt-consumer-phone"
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
            background: "#14160f",
            color: "#ffffff",
            opacity: submitting ? 0.5 : preparing || !file ? 0.84 : 1,
          }}
        >
          {preparing ? "Preparing photo…" : submitting ? "Submitting…" : "Submit receipt →"}
        </button>
      </form>

      <p className="mt-8 text-xs" style={{ color: "rgba(20, 22, 15, 0.52)" }}>
        Spark by Ignite · We'll only use this to verify your purchase.
      </p>
    </Shell>
  );
};

const LABEL_CLS =
  "block text-xs font-medium text-[#4a4e42] mb-1.5";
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

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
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
      <div className="mb-6">
        <a href="https://www.igniteproductions.co/" style={{ textDecoration: "none" }}>
          <img
            src="/legal/spark-logo.png"
            alt="Spark by Ignite"
            style={{ height: 26, width: "auto" }}
          />
        </a>
      </div>
      <div
        className="rounded-xl p-6 sm:p-8"
        style={{ background: "#ffffff", border: "1px solid #dcddd5" }}
      >
        {children}
      </div>
    </div>
  </div>
);

export default ReceiptUpload;
