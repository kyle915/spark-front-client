import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, CheckCircle2, Copy, Send } from "lucide-react";
import {
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import { pitchApiOrigin } from "./pitchDeckTypes";

export type BuyerIntent = "sample_cases" | "expansion_doors" | "buyer_call";

export interface BuyerNextStepIntentOption {
  value: BuyerIntent;
  label: string;
  placeholder: string;
  subjectPrefix?: string;
}

const DEFAULT_INTENT_OPTIONS: ReadonlyArray<BuyerNextStepIntentOption> = [
  {
    value: "sample_cases",
    label: "Request sample cases",
    placeholder: "Which flavors, pack sizes, or distribution centers should we send samples to?",
  },
  {
    value: "expansion_doors",
    label: "Expand to more doors",
    placeholder: "Share target regions, reset timing, or store tiers you'd like to expand into…",
  },
  {
    value: "buyer_call",
    label: "Schedule buyer call",
    placeholder: "Share a couple of times that work this week or next…",
  },
];

const ink = "var(--recap-text, #14160f)";
const muted = "var(--recap-muted, #5c6154)";
const border = "var(--recap-border, #e2e4d8)";
const okInk = "#2b4c08";

export function BuyerNextStepCard({
  kind,
  token,
  brandName,
  defaultCompany,
  accentHex = "#14160f",
  eyebrow = "Next step for retail buyers",
  eyebrowClassName = "text-[11px] font-semibold uppercase tracking-[0.08em] m-0",
  heading,
  description,
  radiogroupAriaLabel = "Request type",
  companyPlaceholder = "Whole Foods Market",
  doorsPlaceholder = "e.g. 45 stores / Northeast region",
  intentOptions = DEFAULT_INTENT_OPTIONS,
  credentials,
  buildCopySummary,
  cardShadow = "0 1px 3px rgba(20, 22, 15, 0.04)",
  dataNoPrint = false,
  footerHint,
}: {
  kind: "pitch" | "program" | "recap" | "report" | "store-dossier";
  token: string;
  brandName: string;
  defaultCompany?: string;
  accentHex?: string;
  eyebrow?: string;
  eyebrowClassName?: string;
  heading?: ReactNode;
  description?: ReactNode;
  radiogroupAriaLabel?: string;
  companyPlaceholder?: string;
  doorsPlaceholder?: string;
  intentOptions?: ReadonlyArray<BuyerNextStepIntentOption>;
  credentials?: RequestCredentials;
  buildCopySummary?: (ctx: {
    intent: BuyerNextStepIntentOption;
    note: string;
    shareUrl: string;
  }) => string;
  cardShadow?: string;
  dataNoPrint?: boolean;
  footerHint?: ReactNode;
}) {
  const [intent, setIntent] = useState<BuyerIntent>("sample_cases");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(defaultCompany ?? "");
  const [storesCount, setStoresCount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const summaryTimerRef = useRef<number | null>(null);
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedAccentBg = safeButtonAccent(accentHex);
  const selectedAccentInk = inkOnAccent(selectedAccentBg);

  useEffect(() => {
    return () => {
      if (summaryTimerRef.current != null) window.clearTimeout(summaryTimerRef.current);
    };
  }, []);

  const handleRadioKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % intentOptions.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + intentOptions.length) % intentOptions.length;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    setIntent(intentOptions[nextIdx].value);
    radioRefs.current[nextIdx]?.focus();
  };

  const activeIntent =
    intentOptions.find((opt) => opt.value === intent) ?? intentOptions[0];

  const handleCopySummary = async () => {
    if (!buildCopySummary) return;
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    const fullBody = buildCopySummary({ intent: activeIntent, note, shareUrl });
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(fullBody);
        setCopiedSummary(true);
        if (summaryTimerRef.current != null) window.clearTimeout(summaryTimerRef.current);
        summaryTimerRef.current = window.setTimeout(() => setCopiedSummary(false), 2200);
      }
    } catch {
      /* clipboard blocked */
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName) {
      setError("Please enter your name.");
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError("Please enter a valid work email.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const origin = pitchApiOrigin();
      const endpoint = `${origin}/api/public/${kind}/${encodeURIComponent(token)}/inquiry`;
      const res = await fetch(endpoint, {
        method: "POST",
        ...(credentials ? { credentials } : {}),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          company: company.trim(),
          intent,
          storesCount: storesCount.trim(),
          note: note.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; message?: string }
        | null;
      if (res.ok && json?.ok) {
        setSentMessage(
          json.message ||
            `Request sent — the ${brandName} team will follow up shortly.`,
        );
        setNote("");
        return;
      }
      setError(
        json?.message ||
          "We couldn't submit your request right now. Please try again in a moment.",
      );
    } catch {
      setError("Network error — please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Buyer next steps"
      {...(dataNoPrint ? { "data-no-print": "true" } : {})}
      className="no-print print:hidden rounded-2xl p-5 sm:p-6 space-y-4"
      style={{
        background: "#ffffff",
        border: `1px solid ${border}`,
        boxShadow: cardShadow,
      }}
    >
      <div className="space-y-1">
          <p className={eyebrowClassName} style={{ color: muted }}>
            {eyebrow}
          </p>
          <h2
            className="display text-lg sm:text-xl font-semibold m-0"
            style={{ letterSpacing: "-0.02em", color: ink }}
          >
            {heading ?? `Ready to sample ${brandName} or expand doors?`}
          </h2>
          <p className="text-xs sm:text-sm m-0" style={{ color: muted }}>
            {description ??
              `Send a direct request to the ${brandName} team — replies go straight to your inbox.`}
          </p>
        </div>

        {sentMessage ? (
          <div
            role="status"
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            style={{
              background: "#ebf3e1",
              border: "1px solid rgba(43, 76, 8, 0.22)",
              color: okInk,
            }}
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 size={18} strokeWidth={2} className="shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold m-0">{sentMessage}</p>
                <p className="text-xs m-0 opacity-85">
                  They can reply directly to {email}.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {buildCopySummary ? (
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                  style={{
                    background: "#ffffff",
                    color: ink,
                    border: `1px solid ${border}`,
                  }}
                >
                  {copiedSummary ? (
                    <Check size={12.5} strokeWidth={2.2} style={{ color: okInk }} aria-hidden="true" />
                  ) : (
                    <Copy size={12.5} strokeWidth={1.85} aria-hidden="true" />
                  )}
                  <span>{copiedSummary ? "Summary copied" : "Copy inquiry summary"}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setSentMessage(null)}
                className="text-xs font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: okInk, background: "transparent", border: "none" }}
              >
                Send another request
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={radiogroupAriaLabel}>
              {intentOptions.map((opt, idx) => {
                const selected = intent === opt.value;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      radioRefs.current[idx] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setIntent(opt.value)}
                    onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-2"
                    style={{
                      background: selected ? selectedAccentBg : "#f6f6f2",
                      color: selected ? selectedAccentInk : ink,
                      border: `1px solid ${selected ? selectedAccentBg : border}`,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Your name <span style={{ color: "#a8340f" }}>*</span>
                </span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Rivera"
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Work email <span style={{ color: "#a8340f" }}>*</span>
                </span>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@retailer.com"
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Retailer / Company
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder={companyPlaceholder}
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Estimated door count <span className="font-normal" style={{ color: muted }}>(optional)</span>
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={storesCount}
                  onChange={(e) => setStoresCount(e.target.value)}
                  placeholder={doorsPlaceholder}
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium" style={{ color: ink }}>
                Notes <span className="font-normal" style={{ color: muted }}>(optional)</span>
              </span>
              <textarea
                rows={2}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={activeIntent.placeholder}
                className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1 resize-y"
                style={{
                  background: "#fafaf7",
                  border: `1px solid ${border}`,
                  color: ink,
                }}
              />
            </label>

            {error ? (
              <p
                role="alert"
                className="text-xs font-medium m-0"
                style={{ color: "#a8340f" }}
              >
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {buildCopySummary ? (
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                  style={{
                    background: "#ffffff",
                    color: ink,
                    border: `1px solid ${border}`,
                  }}
                >
                  {copiedSummary ? (
                    <Check size={13} strokeWidth={2.2} style={{ color: okInk }} aria-hidden="true" />
                  ) : (
                    <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
                  )}
                  <span>{copiedSummary ? "Summary copied" : "Copy inquiry summary"}</span>
                </button>
              ) : (
                <span className="text-[11px]" style={{ color: muted }}>
                  {footerHint ?? `Sent directly to the ${brandName} team — no account needed.`}
                </span>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                style={{
                  background: "#14160f",
                  color: "#ffffff",
                  border: "1px solid #14160f",
                }}
              >
                <Send size={13} strokeWidth={2} />
                <span>{submitting ? "Sending…" : activeIntent.label}</span>
              </button>
            </div>
          </form>
        )}
    </section>
  );
}

export default BuyerNextStepCard;
