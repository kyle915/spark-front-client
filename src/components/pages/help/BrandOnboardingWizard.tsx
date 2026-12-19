import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  HelpCircle,
  Package,
  Palette,
  RefreshCw,
  Users,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { SparkIllustration } from "@/shared/SparkIllustration";
import {
  contrastRatio,
  evaluateElementContrast,
  parseCssColor,
} from "@/theme/wcagContrast";
import {
  addBrandOnboardingFaq,
  addBrandOnboardingSku,
  fetchBrandOnboardingSnapshot,
  inviteBrandOnboardingTeammate,
  saveBrandAccentColor,
} from "./brandOnboardingClient";
import {
  computeBrandOnboardingSummary,
  normalizeHexColor,
  type BrandOnboardingSnapshot,
  type BrandOnboardingStepId,
} from "./brandOnboardingHelpers";

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;
const FIELD = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const OK_PILL = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

const STEP_ICON: Record<BrandOnboardingStepId, React.ReactNode> = {
  identity: <Palette size={15} strokeWidth={1.75} aria-hidden="true" />,
  products: <Package size={15} strokeWidth={1.75} aria-hidden="true" />,
  faqs: <HelpCircle size={15} strokeWidth={1.75} aria-hidden="true" />,
  team: <Users size={15} strokeWidth={1.75} aria-hidden="true" />,
};

export const BrandOnboardingWizard: React.FC = () => {
  const { tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);

  const [snapshot, setSnapshot] = useState<BrandOnboardingSnapshot | null>(null);
  const [loading, setLoading] = useState(Boolean(tenantId));
  const [error, setError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<BrandOnboardingStepId | null>(null);

  // Step 1: accent color
  const [accentHex, setAccentHex] = useState("#EF5A2A");
  const [savingColor, setSavingColor] = useState(false);

  // Step 2: add SKU
  const [skuName, setSkuName] = useState("");
  const [skuDesc, setSkuDesc] = useState("");
  const [savingSku, setSavingSku] = useState(false);

  // Step 3: add FAQ
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [savingFaq, setSavingFaq] = useState(false);

  // Step 4: invite team
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("brand_reviewer");
  const [sendingInvite, setSendingInvite] = useState(false);

  const loadSnapshot = useCallback(async () => {
    if (!tenantId) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await fetchBrandOnboardingSnapshot(String(tenantId), {
        isIgniteAdmin: isAdmin,
        fallbackLogoUrl: tenantMeta?.logo ?? null,
        fallbackName: tenantMeta?.requestUrlName ?? tenantSlug ?? null,
      });
      setSnapshot(next);
      if (next.primaryColor) {
        setAccentHex(next.primaryColor);
      }
      const summary = computeBrandOnboardingSummary(next);
      setActiveStep((prev) => {
        if (prev) return prev;
        return summary.steps.find((s) => !s.done)?.id ?? "identity";
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Couldn't load workspace onboarding state.",
      );
    } finally {
      setLoading(false);
    }
  }, [tenantId, isAdmin, tenantMeta?.logo, tenantMeta?.requestUrlName, tenantSlug]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const summary = useMemo(
    () => (snapshot ? computeBrandOnboardingSummary(snapshot) : null),
    [snapshot],
  );

  const pickerHex = normalizeHexColor(accentHex) ?? "#EF5A2A";

  const accentContrast = useMemo(() => {
    const accentRgba = parseCssColor(pickerHex) ?? { r: 239, g: 90, b: 42, a: 1 };
    const whiteContrast = contrastRatio(
      { r: 255, g: 255, b: 255, a: 1 },
      accentRgba,
    );
    const darkContrast = contrastRatio(
      { r: 17, g: 19, b: 21, a: 1 },
      accentRgba,
    );
    const buttonInk = whiteContrast >= darkContrast ? "#FFFFFF" : "#111315";

    const paperEval = evaluateElementContrast({
      foreground: accentRgba,
      backgroundLayers: ["#FFFFFF"],
      fallbackBackground: "#FFFFFF",
      fontSizePx: 13,
      fontWeight: 600,
    });
    const paperRatio = contrastRatio(paperEval.effectiveFg, paperEval.effectiveBg);

    return {
      buttonInk,
      paperEval,
      paperRatio,
    };
  }, [pickerHex]);

  if (!tenantId) return null;

  const handleSaveAccent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || savingColor) return;
    setSavingColor(true);
    try {
      const savedHex = await saveBrandAccentColor({
        tenantId: String(tenantId),
        hexColor: accentHex,
        darkCssVariables: snapshot.darkCssVariables,
        lightCssVariables: snapshot.lightCssVariables,
      });
      setAccentHex(savedHex);
      showAlert(`Brand accent color saved (${savedHex}).`, "success");
      await loadSnapshot();
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't save brand color.",
        "error",
      );
    } finally {
      setSavingColor(false);
    }
  };

  const handleAddSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skuName.trim() || savingSku) return;
    setSavingSku(true);
    try {
      const created = await addBrandOnboardingSku({
        tenantId: String(tenantId),
        name: skuName,
        description: skuDesc,
      });
      setSkuName("");
      setSkuDesc("");
      showAlert(`Added "${created.name}" to your SKU catalog.`, "success");
      await loadSnapshot();
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't add SKU.",
        "error",
      );
    } finally {
      setSavingSku(false);
    }
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !faqQuestion.trim() || !faqAnswer.trim() || savingFaq) return;
    setSavingFaq(true);
    try {
      const res = await addBrandOnboardingFaq({
        tenantId: String(tenantId),
        existingFaqs: snapshot.existingFaqs,
        existingTalkingPoints: snapshot.talkingPoints,
        question: faqQuestion,
        answer: faqAnswer,
      });
      setFaqQuestion("");
      setFaqAnswer("");
      showAlert(res.message, "success");
      await loadSnapshot();
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't save shopper FAQ.",
        "error",
      );
    } finally {
      setSavingFaq(false);
    }
  };

  const handleInviteTeammate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !inviteEmail.trim() || sendingInvite) return;
    setSendingInvite(true);
    try {
      const msg = await inviteBrandOnboardingTeammate({
        tenantId: String(tenantId),
        email: inviteEmail,
        workspaceRole: inviteRole,
        isBrandAdmin: snapshot.isBrandAdmin,
        isIgniteAdmin: isAdmin,
      });
      setInviteEmail("");
      showAlert(msg, "success");
      await loadSnapshot();
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't send invitation.",
        "error",
      );
    } finally {
      setSendingInvite(false);
    }
  };

  return (
    <section
      id="brand-onboarding"
      aria-label="Self-serve brand onboarding wizard"
      className="spark-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-4 min-w-0">
          <SparkIllustration
            kind="brand-setup"
            size="sm"
            className="hidden sm:block shrink-0"
            style={{ width: 112, height: 84 }}
          />
          <div className="space-y-1 min-w-0">
            <p className="mono text-[10px] uppercase tracking-[0.16em]" style={META}>
              LIVE WORKSPACE ONBOARDING ·{" "}
              {snapshot?.tenantName?.toUpperCase() || "BRAND SETUP"}
            </p>
            <h2
              className="display text-lg sm:text-xl font-bold"
              style={{ letterSpacing: "-0.02em" }}
            >
              {summary?.isComplete
                ? "Your brand workspace is launch-ready"
                : "Finish setting up your brand workspace"}
            </h2>
            <p className="text-xs sm:text-sm" style={SECONDARY}>
              Each step syncs live with your real Brand Kit, product catalog, and workspace team.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {summary ? (
            <span
              className="px-2.5 py-1 rounded-full text-xs font-semibold tab-num"
              style={
                summary.isComplete
                  ? OK_PILL
                  : {
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text)",
                      border: "1px solid var(--spark-border)",
                    }
              }
            >
              {summary.doneCount} / {summary.totalCount} complete ({summary.pct}%)
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            disabled={loading}
            aria-label="Refresh onboarding status"
            className="w-8 h-8 rounded-lg grid place-items-center cursor-pointer transition"
            style={FIELD}
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {summary ? (
        <div
          className="h-2 w-full rounded-full overflow-hidden"
          style={{ background: "var(--spark-surface-2)" }}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={summary.totalCount}
          aria-valuenow={summary.doneCount}
          aria-label="Brand onboarding completion"
        >
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${summary.pct}%`,
              background: "var(--spark-ok-ink)",
            }}
          />
        </div>
      ) : null}

      {loading && !snapshot ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-block h-24 rounded-xl" />
          ))}
        </div>
      ) : error && !snapshot ? (
        <div
          className="rounded-xl p-4 text-xs flex flex-wrap items-center justify-between gap-3"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : snapshot && summary ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {summary.steps.map((step, idx) => {
            const isOpen = activeStep === step.id;
            return (
              <div
                key={step.id}
                className="rounded-xl p-4 space-y-3 transition"
                style={{
                  background: "var(--spark-surface-2)",
                  border: isOpen
                    ? "1px solid var(--spark-text)"
                    : "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveStep(isOpen ? null : step.id)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer bg-transparent border-0 p-0"
                  >
                    <span
                      className="mt-0.5 w-6 h-6 rounded-full shrink-0 flex items-center justify-center mono text-[11px] font-bold"
                      style={
                        step.done
                          ? {
                              background: "var(--spark-ok-ink)",
                              color: "#ffffff",
                            }
                          : {
                              background: "var(--spark-surface)",
                              color: "var(--spark-text)",
                              border: "1px solid var(--spark-border)",
                            }
                      }
                    >
                      {step.done ? <Check size={13} strokeWidth={2.75} /> : idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span style={META}>{STEP_ICON[step.id]}</span>
                        <span className="text-sm font-bold">{step.title}</span>
                      </div>
                      <p className="text-xs mt-0.5 leading-relaxed" style={META}>
                        {step.description}
                      </p>
                    </div>
                  </button>

                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                    style={
                      step.done
                        ? OK_PILL
                        : {
                            background: "var(--spark-surface)",
                            color: "var(--spark-text-secondary)",
                            border: "1px solid var(--spark-border)",
                          }
                    }
                  >
                    {step.done ? "Done" : "Setup"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs pl-8">
                  <span className="font-medium tab-num" style={SECONDARY}>
                    {step.statusLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveStep(isOpen ? null : step.id)}
                    className="text-xs font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {isOpen ? "Hide" : step.done ? "Update" : "Complete inline"}
                  </button>
                </div>

                {isOpen && step.id === "identity" ? (
                  <form
                    onSubmit={(e) => void handleSaveAccent(e)}
                    className="pt-3 pl-8 space-y-3"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center overflow-hidden text-xs font-bold"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        {snapshot.logoUrl ? (
                          <img
                            src={snapshot.logoUrl}
                            alt={`${snapshot.tenantName} logo`}
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <span>
                            {snapshot.tenantName.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-semibold m-0">
                          {snapshot.logoUrl ? "Brand logo active" : "No logo uploaded yet"}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to="/brand-kit"
                            className="text-xs font-semibold inline-flex items-center gap-1 underline"
                            style={{ color: "var(--spark-text)" }}
                          >
                            Brand Kit &amp; Logo
                            <ArrowUpRight size={11} />
                          </Link>
                          {isAdmin ? (
                            <Link
                              to="/customize-theme"
                              className="text-xs inline-flex items-center gap-1 underline"
                              style={META}
                            >
                              Theme &amp; Logo Upload
                              <ArrowUpRight size={11} />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor="onboarding-accent-picker">
                        Brand primary accent color
                      </label>
                      <input
                        id="onboarding-accent-picker"
                        type="color"
                        value={pickerHex}
                        onChange={(e) => setAccentHex(e.target.value.toUpperCase())}
                        className="w-9 h-9 rounded-lg cursor-pointer p-0.5"
                        style={FIELD}
                      />
                      <input
                        type="text"
                        value={accentHex}
                        onChange={(e) => setAccentHex(e.target.value)}
                        placeholder="#EF5A2A"
                        aria-label="Brand primary color hex"
                        className="mono text-xs px-2.5 py-2 rounded-lg w-28"
                        style={FIELD}
                      />
                      <button
                        type="submit"
                        disabled={savingColor}
                        className="spark-btn-primary px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {savingColor ? "Saving…" : "Save color"}
                      </button>
                    </div>

                    {/* Live light-paper brand accent & WCAG 2.1 contrast preview pill */}
                    <div
                      className="rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
                      style={{
                        background: "#FFFFFF",
                        border: "1px solid #E2E4D8",
                        color: "#14160F",
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0"
                          style={{
                            background: pickerHex,
                            color: accentContrast.buttonInk,
                          }}
                        >
                          Recap button
                        </span>
                        <span
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium truncate"
                          style={{ color: "#52554A" }}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: pickerHex }}
                            aria-hidden="true"
                          />
                          <span>On light paper</span>
                        </span>
                      </div>

                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tab-num shrink-0"
                        style={
                          accentContrast.paperEval.passes
                            ? {
                                background: "rgba(63, 92, 18, 0.11)",
                                color: "#2B4C08",
                                border: "1px solid rgba(63, 92, 18, 0.28)",
                              }
                            : {
                                background: "rgba(180, 83, 9, 0.10)",
                                color: "#92400E",
                                border: "1px solid rgba(180, 83, 9, 0.28)",
                              }
                        }
                        title={
                          accentContrast.paperEval.passes
                            ? "Passes WCAG 2.1 AA contrast on white paper (#FFFFFF)"
                            : "Consider a deeper shade for readable text accents on light recap pages"
                        }
                      >
                        {accentContrast.paperEval.passes ? (
                          <CheckCircle2
                            size={12}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            size={12}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          Paper contrast {accentContrast.paperRatio.toFixed(1)}:1 ·{" "}
                          {accentContrast.paperEval.forbiddenNeonLime
                            ? "Neon on light"
                            : accentContrast.paperEval.passes
                              ? "AA"
                              : "Low contrast"}
                        </span>
                      </span>
                    </div>
                  </form>
                ) : null}

                {isOpen && step.id === "products" ? (
                  <form
                    onSubmit={(e) => void handleAddSku(e)}
                    className="pt-3 pl-8 space-y-2.5"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {snapshot.skuNames.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {snapshot.skuNames.slice(0, 6).map((name) => (
                          <span key={name} className="chip chip-sm chip-muted">
                            {name}
                          </span>
                        ))}
                        {snapshot.skuNames.length > 6 ? (
                          <span className="chip chip-sm chip-muted tab-num">
                            +{snapshot.skuNames.length - 6} more
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="space-y-2">
                      <input
                        type="text"
                        required
                        value={skuName}
                        onChange={(e) => setSkuName(e.target.value)}
                        placeholder="SKU name (e.g. Blood Orange 12oz 4-Pack)"
                        aria-label="New SKU name"
                        className="w-full px-3 py-2 rounded-lg text-xs"
                        style={FIELD}
                      />
                      <input
                        type="text"
                        value={skuDesc}
                        onChange={(e) => setSkuDesc(e.target.value)}
                        placeholder="Short tasting note or pack size (optional)"
                        aria-label="New SKU description"
                        className="w-full px-3 py-2 rounded-lg text-xs"
                        style={FIELD}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="submit"
                        disabled={savingSku || !skuName.trim()}
                        className="spark-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {savingSku ? "Adding…" : "Add SKU"}
                      </button>
                      <div className="flex flex-wrap items-center gap-3">
                        <Link
                          to="/brand-kit?tab=studio"
                          className="text-xs font-semibold inline-flex items-center gap-1 underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          Clean SKU packshots
                          <ArrowUpRight size={11} />
                        </Link>
                        <Link
                          to="/brand-kit"
                          className="text-xs font-semibold inline-flex items-center gap-1 underline"
                          style={SECONDARY}
                        >
                          View full Brand Kit
                          <ArrowUpRight size={11} />
                        </Link>
                      </div>
                    </div>
                  </form>
                ) : null}

                {isOpen && step.id === "faqs" ? (
                  <form
                    onSubmit={(e) => void handleAddFaq(e)}
                    className="pt-3 pl-8 space-y-2.5"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <input
                      type="text"
                      required
                      value={faqQuestion}
                      onChange={(e) => setFaqQuestion(e.target.value)}
                      placeholder="Question (e.g. Is this gluten-free or zero sugar?)"
                      aria-label="Shopper FAQ question"
                      className="w-full px-3 py-2 rounded-lg text-xs"
                      style={FIELD}
                    />
                    <textarea
                      required
                      rows={2}
                      value={faqAnswer}
                      onChange={(e) => setFaqAnswer(e.target.value)}
                      placeholder="Short answer ambassadors can share at the sampling table"
                      aria-label="Shopper FAQ answer"
                      className="w-full px-3 py-2 rounded-lg text-xs resize-y"
                      style={FIELD}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="submit"
                        disabled={savingFaq || !faqQuestion.trim() || !faqAnswer.trim()}
                        className="spark-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {savingFaq ? "Saving…" : "Save Shopper Q&A"}
                      </button>
                      <Link
                        to="/brand-kit"
                        className="text-xs font-semibold inline-flex items-center gap-1 underline"
                        style={SECONDARY}
                      >
                        Edit talking points
                        <ArrowUpRight size={11} />
                      </Link>
                    </div>
                  </form>
                ) : null}

                {isOpen && step.id === "team" ? (
                  <div
                    className="pt-3 pl-8 space-y-2.5"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {snapshot.canInviteTeam ? (
                      <form
                        onSubmit={(e) => void handleInviteTeammate(e)}
                        className="space-y-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="email"
                            required
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            placeholder="teammate@brand.com"
                            aria-label="Teammate email address"
                            className="flex-1 min-w-[160px] px-3 py-2 rounded-lg text-xs"
                            style={FIELD}
                          />
                          {snapshot.isBrandAdmin ? (
                            <select
                              value={inviteRole}
                              onChange={(e) => setInviteRole(e.target.value)}
                              aria-label="Teammate workspace role"
                              className="px-2.5 py-2 rounded-lg text-xs"
                              style={FIELD}
                            >
                              <option value="brand_reviewer">Reviewer</option>
                              <option value="brand_admin">Brand Admin</option>
                            </select>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="submit"
                            disabled={sendingInvite || !inviteEmail.trim()}
                            className="spark-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            {sendingInvite ? "Sending…" : "Send invite"}
                          </button>
                          <Link
                            to="/workspace"
                            className="text-xs font-semibold inline-flex items-center gap-1 underline"
                            style={SECONDARY}
                          >
                            Manage workspace team
                            <ArrowUpRight size={11} />
                          </Link>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-1.5 text-xs" style={META}>
                        <p className="m-0">
                          Workspace admins can invite teammates directly. Ask your brand admin or
                          reach out to Ignite to add seats.
                        </p>
                        <Link
                          to="/help"
                          className="font-semibold inline-flex items-center gap-1 underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          Contact Ignite Support
                          <ArrowUpRight size={11} />
                        </Link>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};

export default BrandOnboardingWizard;
