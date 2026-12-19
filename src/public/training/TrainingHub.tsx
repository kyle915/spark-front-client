/**
 * Public BA Brand Training & Readiness Hub — `/training/:code`, no login.
 *
 * Offline-cached single page combining:
 * 1. Guide & Media — Brand Kit talking points, target MSRP, active SKUs, and
 *    training videos/PDFs/guides.
 * 2. FAQs & Ask AI — searchable live Shopper FAQs + pre-shift AI Brand Coach
 *    strictly grounded in the brand's own material.
 * 3. Readiness Check & Credentials — lightweight name + phone/email lookup,
 *    3–5 question readiness quiz with instant corrective explanations,
 *    compliance attestation, verified Brand Certification badge, and web
 *    upload for compliance credentials (TABC, food handler, ID).
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { toSafeEmbedSrc, toSafeHref } from "@/utils/safeUrl";
import { useParams, useSearchParams } from "react-router";
import { ArrowLeft, CheckCircle2, Mic, Search, ShieldCheck, X } from "lucide-react";
import PublicDeadLink from "@/public/PublicDeadLink";
import { SparkIllustration } from "@/shared/SparkIllustration";
import {
  RECEIPT_UPLOAD_PREP,
  prepareImageForUpload,
  snapshotFileToMemory,
} from "@/utils/compressImageForUpload";
import { useRealtimeVoice } from "@/components/pages/checkin/useRealtimeVoice";
import { tenantLogoPlate } from "@/layout/tenantLogo";
import {
  trainingHubLogoSrc,
  trainingHubTheme,
  type TrainingHubTheme,
} from "./trainingHubTheme";
import FieldLangToggle from "@/components/pages/checkin/FieldLangToggle";
import { tf, useFieldLocale } from "@/components/pages/checkin/fieldLocale";

type ResourceKind = "video" | "pdf" | "link" | "page";

type Resource = {
  id: number;
  kind: ResourceKind;
  title: string;
  description: string;
  url: string;
  embedUrl: string | null;
  metaLabel: string;
};

type BrandKitFaq = { question: string; answer: string };
type BrandKitSku = {
  id: string;
  name: string;
  category?: string | null;
  description?: string;
  imageUrl?: string | null;
};
type BrandKitPayload = {
  talkingPoints: string;
  targetMsrp: string | null;
  shopperFaqs: BrandKitFaq[];
  activeSkus: BrandKitSku[];
  idealSetupImageUrl?: string | null;
  idealSetupNote?: string;
};
type QuizQuestion = {
  id: number;
  order: number;
  prompt: string;
  choices: string[];
};
type CredentialOption = { docType: string; label: string };
type QuizConfig = {
  version: number;
  passingScorePct: number;
  attestationText: string;
  enforcementMode: string;
  requiredCredentials: CredentialOption[];
  availableCredentialTypes: CredentialOption[];
  questions: QuizQuestion[];
};

type Hub = {
  code: string;
  title: string;
  subtitle: string;
  intro: string;
  brandName: string;
  brandKit?: BrandKitPayload;
  aiQaAvailable?: boolean;
  quiz?: QuizConfig;
  resources: Resource[];
};

type QuizResultItem = {
  questionId: number;
  prompt: string;
  chosenIndex: number | null;
  correctIndex: number;
  correctChoice: string;
  isCorrect: boolean;
  explanation: string;
};

type QuizSubmitResponse = {
  ok: boolean;
  passed: boolean;
  scoreCorrect: number;
  scoreTotal: number;
  scorePct: number;
  passingScorePct: number;
  quizVersion: number;
  certification: {
    uuid: string;
    quizVersion: number;
    certifiedAt: string;
    expiresAt: string | null;
  } | null;
  results: QuizResultItem[];
  message?: string;
};

type UploadedCredentialSummary = {
  id: string;
  docType: string;
  docTypeLabel: string;
  title: string;
  expiresOn: string | null;
  expiryState: string;
  verificationStatus: string;
};

type BaStatusResponse = {
  certified: boolean;
  needsRecert: boolean;
  status: string;
  certifiedAt: string | null;
  expiresAt: string | null;
  quizVersion: number | null;
  currentVersion: number;
  missingCredentials: string[];
  credentials: UploadedCredentialSummary[];
};

type HubTab = "guide" | "faqs" | "check";
type HubSection = "guide" | "resources" | "faqs" | "quiz";

const STUDIO_INPUT_CLASS =
  "spark-input w-full min-h-[44px] px-3 py-2.5 text-[14.5px] rounded-[8px] box-border";

function trainingInputStyle(
  theme: TrainingHubTheme,
  extra?: CSSProperties,
): CSSProperties {
  return {
    fontFamily: BODY,
    borderColor: theme.cardBorder,
    background: theme.isLiquidDeath ? "#141414" : "#ffffff",
    color: theme.text,
    ...(theme.isLiquidDeath ? { borderRadius: 4 } : null),
    ...extra,
  };
}

function apiOrigin(): string {
  try {
    return new URL(import.meta.env.VITE_GRAPHQL_ENDPOINT as string).origin;
  } catch {
    return "";
  }
}

const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const BODY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif';

const KIND_LABEL: Record<ResourceKind, string> = {
  page: "Guide",
  video: "Video",
  pdf: "PDF",
  link: "Website",
};

const TRAINING_CACHE_PREFIX = "spark:training-hub:v2:";
const BA_IDENTITY_KEY = "spark:training-ba-identity:v1";
const BA_IDENTITY_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function openExternally(url: string) {
  const safe = toSafeHref(url);
  if (!safe) return;
  window.open(safe, "_blank", "noopener,noreferrer");
}

function readCachedTrainingHub(code: string): Hub | null {
  if (!code || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${TRAINING_CACHE_PREFIX}${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Hub;
    return parsed && typeof parsed.brandName === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedTrainingHub(code: string, hub: Hub): void {
  if (!code || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${TRAINING_CACHE_PREFIX}${code}`,
      JSON.stringify(hub),
    );
  } catch {
    /* private mode or quota full */
  }
}

function clearSavedIdentity() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BA_IDENTITY_KEY);
  } catch {
    /* ignore */
  }
}

function readSavedIdentity(): { name: string; email: string; phone: string } {
  if (typeof window === "undefined") return { name: "", email: "", phone: "" };
  try {
    const raw = window.localStorage.getItem(BA_IDENTITY_KEY);
    if (!raw) return { name: "", email: "", phone: "" };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.savedAt === "number" &&
      Number.isFinite(parsed.savedAt) &&
      Date.now() - parsed.savedAt > BA_IDENTITY_TTL_MS
    ) {
      clearSavedIdentity();
      return { name: "", email: "", phone: "" };
    }
    return {
      name: typeof parsed.name === "string" ? parsed.name : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
    };
  } catch {
    return { name: "", email: "", phone: "" };
  }
}

function writeSavedIdentity(val: { name: string; email: string; phone: string }) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      BA_IDENTITY_KEY,
      JSON.stringify({ ...val, savedAt: Date.now() }),
    );
  } catch {
    /* ignore */
  }
}

function formatCredentialDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export interface BaVerifiedCredentialCardProps {
  ambassadorName: string;
  brandName: string;
  moduleTitle: string;
  quizVersion: number;
  certifiedAt?: string | null;
  expiresAt?: string | null;
  scoreCorrect?: number | null;
  scoreTotal?: number | null;
  scorePct?: number | null;
  credentialId?: string | null;
  theme: TrainingHubTheme;
}

/**
 * Screenshot-ready archival Verified Brand Ambassador Credential Card rendered
 * on TrainingHub once a BA has completed / passed brand readiness training.
 */
export function BaVerifiedCredentialCard({
  ambassadorName,
  brandName,
  moduleTitle,
  quizVersion,
  certifiedAt,
  expiresAt,
  scoreCorrect,
  scoreTotal,
  scorePct,
  credentialId,
  theme,
}: BaVerifiedCredentialCardProps) {
  const dark = theme.isLiquidDeath;
  const completedLabel = formatCredentialDate(certifiedAt);
  const expiresLabel = formatCredentialDate(expiresAt);
  const hasScore =
    scoreCorrect != null && scoreTotal != null && scoreTotal > 0;
  const verifyInk = dark ? "#86efac" : "#2b4c08";
  const verifyBg = dark ? "rgba(22, 163, 74, 0.16)" : "#ebf3e1";
  const verifyBorder = dark
    ? "rgba(134, 239, 172, 0.34)"
    : "rgba(43, 76, 8, 0.24)";
  const shortCode = credentialId
    ? credentialId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase()
    : "";

  return (
    <section
      aria-label="Verified Brand Ambassador Credential"
      data-testid="ba-verified-credential-card"
      style={{
        border: `1.5px solid ${verifyBorder}`,
        background: theme.cardBg,
        borderRadius: dark ? 2 : 16,
        overflow: "hidden",
        boxShadow: dark
          ? "0 10px 28px rgba(0, 0, 0, 0.35)"
          : "0 2px 12px rgba(20, 22, 15, 0.05)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          padding: "11px 18px",
          background: verifyBg,
          borderBottom: `1px solid ${verifyBorder}`,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontFamily: MONO,
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: verifyInk,
          }}
        >
          <ShieldCheck size={14} strokeWidth={2.2} aria-hidden="true" />
          Verified Brand Ambassador
        </span>
        <span
          style={{
            fontFamily: MONO,
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: verifyInk,
          }}
        >
          Certified · v{quizVersion}
        </span>
      </div>

      <div
        style={{
          padding: "20px 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 18,
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 10,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: theme.muted,
              marginBottom: 4,
            }}
          >
            {brandName || "Brand"} · Brand Readiness Credential
          </div>
          <h3
            style={{
              fontFamily: theme.displayFont,
              fontSize: "clamp(22px, 5vw, 28px)",
              lineHeight: 1.08,
              margin: "0 0 6px",
              color: theme.text,
              letterSpacing: "-0.02em",
            }}
          >
            {ambassadorName.trim() || "Brand Ambassador"}
          </h3>
          <p
            style={{
              margin: "0 0 12px",
              fontSize: 14,
              fontWeight: 600,
              color: theme.description,
              lineHeight: 1.4,
            }}
          >
            {moduleTitle}
          </p>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "8px 16px",
              fontFamily: MONO,
              fontSize: 11,
              color: theme.muted,
            }}
          >
            {completedLabel ? (
              <span>
                Completed{" "}
                <strong style={{ color: theme.text }}>{completedLabel}</strong>
              </span>
            ) : (
              <span>
                Status <strong style={{ color: verifyInk }}>Verified</strong>
              </span>
            )}
            {hasScore ? (
              <span>
                Score{" "}
                <strong style={{ color: theme.text }}>
                  {scoreCorrect}/{scoreTotal}
                  {scorePct != null ? ` (${scorePct}%)` : ""}
                </strong>
              </span>
            ) : null}
            {expiresLabel ? (
              <span>
                Valid through{" "}
                <strong style={{ color: theme.text }}>{expiresLabel}</strong>
              </span>
            ) : null}
          </div>
        </div>

        <SparkIllustration
          kind="ba-certified"
          size="sm"
          className="shrink-0"
        />
      </div>

      <div
        style={{
          padding: "10px 18px",
          borderTop: `1px solid ${theme.cardBorder}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          fontFamily: MONO,
          fontSize: 10,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: theme.muted,
        }}
      >
        <span>Spark by Ignite Productions</span>
        <span>{shortCode ? `ID · ${shortCode}` : "Archival Field Credential"}</span>
      </div>
    </section>
  );
}

function ResourceCard({
  res,
  index,
  theme,
}: {
  res: Resource;
  index: number;
  theme: TrainingHubTheme;
}) {
  const [playing, setPlaying] = useState(false);
  const isVideo = res.kind === "video";
  const selfHostedVideo = isVideo && !res.embedUrl;

  return (
    <li
      style={{
        listStyle: "none",
        border: `1px solid ${theme.cardBorder}`,
        background: theme.cardBg,
        borderRadius: theme.isLiquidDeath ? 0 : 14,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ display: "flex", gap: 16, padding: "20px 18px" }}>
        <div
          aria-hidden="true"
          style={{
            fontFamily: theme.displayFont,
            fontSize: 30,
            lineHeight: 1,
            color: theme.accent,
            minWidth: 38,
          }}
        >
          {String(index + 1).padStart(2, "0")}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 10,
              letterSpacing: "0.18em",
              color: theme.muted,
              textTransform: "uppercase",
              marginBottom: 8,
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <span>{KIND_LABEL[res.kind]}</span>
            {res.metaLabel ? (
              <span style={{ color: theme.secondary }}>{res.metaLabel}</span>
            ) : null}
          </div>

          <h2
            style={{
              fontFamily: theme.displayFont,
              fontSize: "clamp(19px, 4.8vw, 24px)",
              lineHeight: 1.12,
              color: theme.text,
              margin: "0 0 8px",
              textWrap: "balance",
            }}
          >
            {res.title}
          </h2>

          {res.description ? (
            <p
              style={{
                fontFamily: BODY,
                fontSize: 14.5,
                lineHeight: 1.55,
                color: theme.description,
                margin: "0 0 14px",
                maxWidth: "60ch",
              }}
            >
              {res.description}
            </p>
          ) : null}

          {!isVideo ? (
            <button
              type="button"
              onClick={() => openExternally(res.url)}
              className="spark-press"
              style={{
                fontFamily: MONO,
                fontSize: 12,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: theme.buttonColor,
                background: theme.buttonBg,
                border: "none",
                borderRadius: theme.isLiquidDeath ? 0 : 10,
                padding: "11px 18px",
                cursor: "pointer",
                minHeight: 44,
              }}
            >
              {res.kind === "pdf" ? "Open PDF" : "Open"}
            </button>
          ) : null}

          {isVideo && !playing ? (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              className="spark-press"
              style={{
                fontFamily: MONO,
                fontSize: 12,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: theme.buttonColor,
                background: theme.videoButtonBg,
                border: "none",
                borderRadius: theme.isLiquidDeath ? 0 : 10,
                padding: "11px 18px",
                cursor: "pointer",
                minHeight: 44,
              }}
            >
              Play video
            </button>
          ) : null}
        </div>
      </div>

      {isVideo && playing ? (
        <div style={{ background: "#000" }}>
          {selfHostedVideo ? (
            <video
              src={res.url}
              poster="/training/ld/video-poster.jpg"
              controls
              autoPlay
              playsInline
              preload="metadata"
              style={{ width: "100%", display: "block", maxHeight: "70vh" }}
            />
          ) : toSafeEmbedSrc(res.embedUrl ?? res.url) ? (
            <div style={{ position: "relative", paddingTop: "56.25%" }}>
              <iframe
                src={toSafeEmbedSrc(res.embedUrl ?? res.url) ?? undefined}
                title={res.title}
                allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  border: "none",
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function resolveInitialTrainingTab(tabParam: string | null | undefined): {
  tab: HubTab;
  section: HubSection;
} {
  const normalized = (tabParam ?? "").trim().toLowerCase();
  if (
    normalized === "readiness" ||
    normalized === "check" ||
    normalized === "quiz" ||
    normalized === "credentials"
  ) {
    return { tab: "check", section: "quiz" };
  }
  if (normalized === "faqs" || normalized === "faq" || normalized === "qa") {
    return { tab: "faqs", section: "faqs" };
  }
  if (normalized === "resources") {
    return { tab: "guide", section: "resources" };
  }
  return { tab: "guide", section: "guide" };
}

function returnToOpenShifts(): void {
  if (typeof window === "undefined") return;
  try {
    if (window.opener && !window.opener.closed) {
      window.close();
      return;
    }
  } catch {
    /* cross-origin opener guard */
  }
  try {
    if (
      typeof document !== "undefined" &&
      document.referrer &&
      new URL(document.referrer).origin === window.location.origin &&
      new URL(document.referrer).pathname.startsWith("/jobs/")
    ) {
      window.location.href = document.referrer;
      return;
    }
  } catch {
    /* malformed referrer */
  }
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.close();
  }
}

export default function TrainingHub() {
  const { code = "" } = useParams<{ code: string }>();
  const [searchParams] = useSearchParams();
  const initialRouteState = resolveInitialTrainingTab(searchParams.get("tab"));
  const returnToJobs = (searchParams.get("returnTo") ?? "").trim().toLowerCase() === "jobs";
  const didAutoScrollTabRef = useRef(false);
  const [hub, setHub] = useState<Hub | null>(() => readCachedTrainingHub(code));
  const [fromOfflineCache, setFromOfflineCache] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !readCachedTrainingHub(code));
  const [activeTab, setActiveTab] = useState<HubTab>(initialRouteState.tab);
  const [activeSection, setActiveSection] = useState<HubSection>(initialRouteState.section);

  // Searchable SKUs, FAQs & pre-shift AI Brand Coach state
  const [skuQuery, setSkuQuery] = useState("");
  const [faqQuery, setFaqQuery] = useState("");
  const [lang] = useFieldLocale();
  const pitchCoach = useRealtimeVoice();
  const [qaInput, setQaInput] = useState("");
  const [qaBusy, setQaBusy] = useState(false);
  const [qaReply, setQaReply] = useState<{
    question: string;
    answer: string;
    answered: boolean;
    source: string;
  } | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);

  // BA Identity, Readiness Check & Credential Upload state
  const initialIdentity = useMemo(() => readSavedIdentity(), []);
  const [baName, setBaName] = useState(initialIdentity.name);
  const [baEmail, setBaEmail] = useState(initialIdentity.email);
  const [baPhone, setBaPhone] = useState(initialIdentity.phone);
  const [baStatus, setBaStatus] = useState<BaStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [attested, setAttested] = useState(false);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizResult, setQuizResult] = useState<QuizSubmitResponse | null>(null);

  const [credType, setCredType] = useState("alcohol_cert");
  const [credTitle, setCredTitle] = useState("");
  const [credExpiresOn, setCredExpiresOn] = useState("");
  const [credUploading, setCredUploading] = useState(false);
  const uploadingRef = useRef(false);
  const [credMsg, setCredMsg] = useState<string | null>(null);
  const [credWarnings, setCredWarnings] = useState<string[]>([]);
  const [credErr, setCredErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const cached = readCachedTrainingHub(code);
    if (!cached) setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiOrigin()}/api/public/training/${encodeURIComponent(code)}`,
      );
      if (!res.ok) {
        if (res.status !== 404 && cached) {
          setHub(cached);
          setFromOfflineCache(true);
          return;
        }
        setError(
          res.status === 404
            ? "This training link isn't active. Check the link, or ask your Ignite contact for a new one."
            : "Couldn't load the training. Check your connection and try again.",
        );
        return;
      }
      const fresh = (await res.json()) as Hub;
      setHub(fresh);
      setFromOfflineCache(false);
      writeCachedTrainingHub(code, fresh);
      const firstReq = fresh.quiz?.requiredCredentials?.[0]?.docType;
      if (firstReq) setCredType(firstReq);
    } catch {
      if (cached) {
        setHub(cached);
        setFromOfflineCache(true);
      } else {
        setError("Couldn't load the training. Check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  const checkBaStatus = useCallback(
    async (emailVal: string, phoneVal: string) => {
      if (!code || (!emailVal.trim() && !phoneVal.trim())) return;
      setStatusLoading(true);
      try {
        const res = await fetch(
          `${apiOrigin()}/api/public/training/${encodeURIComponent(code)}/status`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: emailVal.trim(), phone: phoneVal.trim() }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as BaStatusResponse;
          setBaStatus(data);
        }
      } catch {
        /* offline: status check is optional */
      } finally {
        setStatusLoading(false);
      }
    },
    [code],
  );

  useEffect(() => {
    if (hub && (initialIdentity.email || initialIdentity.phone)) {
      void checkBaStatus(initialIdentity.email, initialIdentity.phone);
    }
  }, [hub, initialIdentity.email, initialIdentity.phone, checkBaStatus]);

  const ignoreScrollSyncUntilRef = useRef(0);

  const scrollToSectionAnchor = useCallback((anchorId: string) => {
    if (typeof document === "undefined") return;
    const el = document.getElementById(anchorId);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const jumpToSection = useCallback(
    (section: HubSection) => {
      const targetTab: HubTab =
        section === "faqs" ? "faqs" : section === "quiz" ? "check" : "guide";
      const anchorId = `training-section-${section}`;
      ignoreScrollSyncUntilRef.current = Date.now() + 650;
      setActiveSection(section);
      if (activeTab !== targetTab) {
        setActiveTab(targetTab);
        if (typeof window !== "undefined") {
          window.requestAnimationFrame(() => scrollToSectionAnchor(anchorId));
        }
      } else {
        scrollToSectionAnchor(anchorId);
      }
    },
    [activeTab, scrollToSectionAnchor],
  );

  const resourceCount = hub?.resources?.length ?? 0;
  const hasReadinessContent = Boolean(
    hub?.quiz &&
      (hub.quiz.questions.length > 0 ||
        hub.quiz.attestationText ||
        hub.quiz.requiredCredentials.length > 0),
  );
  useEffect(() => {
    if (
      didAutoScrollTabRef.current ||
      !hub ||
      initialRouteState.section !== "quiz" ||
      !hasReadinessContent
    ) {
      return;
    }
    didAutoScrollTabRef.current = true;
    setActiveTab("check");
    setActiveSection("quiz");
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() =>
        scrollToSectionAnchor("training-section-quiz"),
      );
    }
  }, [hub, hasReadinessContent, initialRouteState.section, scrollToSectionAnchor]);
  useEffect(() => {
    if (
      activeTab !== "guide" ||
      resourceCount === 0 ||
      typeof IntersectionObserver === "undefined" ||
      typeof document === "undefined"
    ) {
      return;
    }
    const resourcesEl = document.getElementById("training-section-resources");
    if (!resourcesEl) return;
    let mounted = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!mounted) {
          mounted = true;
          return;
        }
        if (Date.now() < ignoreScrollSyncUntilRef.current) return;
        const entry = entries[0];
        if (!entry) return;
        setActiveSection(entry.isIntersecting ? "resources" : "guide");
      },
      { rootMargin: "-90px 0px -65% 0px", threshold: 0.01 },
    );
    observer.observe(resourcesEl);
    return () => observer.disconnect();
  }, [activeTab, resourceCount]);

  const handleAskAi = async (e: FormEvent) => {
    e.preventDefault();
    const q = qaInput.trim();
    if (q.length < 3 || qaBusy) return;
    setQaBusy(true);
    setQaError(null);
    try {
      const res = await fetch(
        `${apiOrigin()}/api/public/training/${encodeURIComponent(code)}/question`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: q,
            email: baEmail.trim(),
            phone: baPhone.trim(),
            lang,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        answer?: string;
        answered?: boolean;
        source?: string;
        message?: string;
      };
      if (!res.ok) {
        setQaError(data.message || "Couldn't get an answer right now.");
      } else {
        setQaReply({
          question: q,
          answer: data.answer || "",
          answered: Boolean(data.answered),
          source: data.source || "",
        });
        setQaInput("");
      }
    } catch {
      setQaError("You appear offline — use the saved Shopper FAQs above until signal returns.");
    } finally {
      setQaBusy(false);
    }
  };

  const focusTrainingTarget = (id: string) => {
    if (typeof document === "undefined") return;
    const el = document.getElementById(id);
    if (!el) return;
    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const focusable = el.matches("input, select, textarea, button")
      ? el
      : (el.querySelector<HTMLElement>(
          'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
        ) ?? el);
    focusable.focus({ preventScroll: true });
  };

  const handleQuizSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hub?.quiz || quizBusy) return;
    setQuizError(null);
    if (!baName.trim()) {
      setQuizError("Enter your full name first.");
      focusTrainingTarget("training-ba-name");
      return;
    }
    if (!baEmail.trim() && !baPhone.trim()) {
      setQuizError("Enter your email or 10-digit cell number so we can save your certification.");
      focusTrainingTarget("training-ba-email");
      return;
    }
    const unanswered = hub.quiz.questions.find((q) => answers[q.id] === undefined);
    if (unanswered) {
      setQuizError("Answer every question before submitting.");
      focusTrainingTarget(`training-quiz-q-${unanswered.id}`);
      return;
    }
    if (hub.quiz.attestationText && !attested) {
      setQuizError("Check the brand compliance acknowledgment box to finish.");
      focusTrainingTarget("training-quiz-attestation");
      return;
    }

    writeSavedIdentity({ name: baName.trim(), email: baEmail.trim(), phone: baPhone.trim() });
    setQuizBusy(true);
    try {
      const res = await fetch(
        `${apiOrigin()}/api/public/training/${encodeURIComponent(code)}/quiz-submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: baName.trim(),
            email: baEmail.trim(),
            phone: baPhone.trim(),
            attested,
            answers,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as QuizSubmitResponse;
      if (!res.ok || !data.ok) {
        setQuizError(data.message || "Couldn't submit your check. Try again.");
      } else {
        setQuizResult(data);
        if (data.passed) {
          void checkBaStatus(baEmail.trim(), baPhone.trim());
        }
      }
    } catch {
      setQuizError("You appear offline — connect to signal to submit your readiness check.");
    } finally {
      setQuizBusy(false);
    }
  };

  const handleCredentialUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file || uploadingRef.current) return;
    if (!baEmail.trim() && !baPhone.trim()) {
      setCredErr("Enter your name and email or cell number above first.");
      return;
    }
    uploadingRef.current = true;
    writeSavedIdentity({ name: baName.trim(), email: baEmail.trim(), phone: baPhone.trim() });
    setCredUploading(true);
    setCredErr(null);
    setCredMsg(null);
    setCredWarnings([]);
    try {
      const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name);
      let uploadFile: File = file;
      if (!isPdf) {
        const memFile = await snapshotFileToMemory(file);
        uploadFile = await prepareImageForUpload(memFile, RECEIPT_UPLOAD_PREP);
      }
      const fd = new FormData();
      fd.append("docType", credType);
      if (credTitle.trim()) fd.append("title", credTitle.trim());
      if (credExpiresOn.trim()) fd.append("expiresOn", credExpiresOn.trim());
      fd.append("name", baName.trim());
      fd.append("email", baEmail.trim());
      fd.append("phone", baPhone.trim());
      fd.append("file", uploadFile);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
      let res: Response;
      try {
        res = await fetch(
          `${apiOrigin()}/api/public/training/${encodeURIComponent(code)}/credentials/upload`,
          { method: "POST", body: fd, signal: controller.signal },
        );
      } finally {
        window.clearTimeout(timeoutId);
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        aiVerification?: {
          checked?: boolean;
          expiresOn?: string | null;
          warnings?: string[];
        } | null;
      };
      if (!res.ok || !data.ok) {
        setCredErr(data.message || data.error || "Upload failed. Try again.");
      } else {
        const ai = data.aiVerification;
        const expNote = ai?.checked && ai.expiresOn ? ` (detected exp ${ai.expiresOn})` : "";
        setCredMsg(`Credential uploaded for Ignite review${expNote}.`);
        setCredWarnings(Array.isArray(ai?.warnings) ? ai.warnings.filter(Boolean) : []);
        setCredTitle("");
        setCredExpiresOn("");
        void checkBaStatus(baEmail.trim(), baPhone.trim());
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setCredErr("Upload timed out — check your signal and try again.");
      } else {
        setCredErr("You appear offline — try uploading again when you have signal.");
      }
    } finally {
      uploadingRef.current = false;
      setCredUploading(false);
    }
  };

  const theme = trainingHubTheme(hub?.brandName);
  const shell = (children: ReactNode) => (
    <div
      data-theme="spark-v2"
      data-spark-mode={theme.isLiquidDeath ? "dark" : "light"}
      style={{
        minHeight: "100dvh",
        background: theme.bg,
        color: theme.text,
        fontFamily: BODY,
        colorScheme: theme.isLiquidDeath ? "dark" : "light",
        padding: "0 0 calc(72px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "0 18px" }}>
        {children}
      </div>
    </div>
  );

  if (loading) {
    return shell(
      <main
        aria-busy="true"
        aria-label="Loading brand training hub"
        style={{
          paddingTop: 44,
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <header style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            className="skeleton-block"
            style={{ height: 12, width: 168, borderRadius: 6 }}
          />
          <div
            className="skeleton-block"
            style={{ height: 38, width: "min(72%, 380px)", borderRadius: 10 }}
          />
          <div
            className="skeleton-block"
            style={{ height: 16, width: "min(56%, 280px)", borderRadius: 6 }}
          />
        </header>
        <div style={{ display: "flex", gap: 8 }}>
          <div
            className="skeleton-block"
            style={{ height: 40, width: 118, borderRadius: 10 }}
          />
          <div
            className="skeleton-block"
            style={{ height: 40, width: 146, borderRadius: 10 }}
          />
          <div
            className="skeleton-block"
            style={{ height: 40, width: 158, borderRadius: 10 }}
          />
        </div>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{
              border: `1px solid ${theme.cardBorder}`,
              background: theme.cardBg,
              borderRadius: theme.isLiquidDeath ? 0 : 14,
              padding: 18,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              className="skeleton-block"
              style={{ height: 18, width: "42%", borderRadius: 6 }}
            />
            <div
              className="skeleton-block"
              style={{ height: 14, width: "86%", borderRadius: 6 }}
            />
            <div
              className="skeleton-block"
              style={{ height: 14, width: "68%", borderRadius: 6 }}
            />
          </div>
        ))}
      </main>,
    );
  }

  if (error || !hub) {
    return (
      <PublicDeadLink
        eyebrow="Training"
        title="This training link isn't active."
        message={
          error ||
          "Check the link you were sent, or ask your Ignite contact for a new one."
        }
      />
    );
  }

  const logoSrc = theme.isLiquidDeath ? null : trainingHubLogoSrc(hub.brandName);
  const logoPlate = tenantLogoPlate({ name: hub.brandName }, true);
  const kit = hub.brandKit;
  const faqs = kit?.shopperFaqs ?? [];
  const activeSkus = kit?.activeSkus ?? [];
  const quiz = hub.quiz;
  const hasQuizOrCreds = Boolean(
    quiz &&
      (quiz.questions.length > 0 ||
        quiz.attestationText ||
        quiz.requiredCredentials.length > 0),
  );
  const hasFaqsOrQa = faqs.length > 0 || Boolean(hub.aiQaAvailable);
  const isCertified = Boolean(baStatus?.certified || quizResult?.passed);
  const normalizedSkuQuery = skuQuery.trim().toLowerCase();
  const filteredSkus = normalizedSkuQuery
    ? activeSkus.filter((sku) => {
        const hay = [sku.name, sku.category ?? "", sku.description ?? ""]
          .join(" ")
          .toLowerCase();
        return hay.includes(normalizedSkuQuery);
      })
    : activeSkus;
  const filteredFaqs = faqQuery.trim()
    ? faqs.filter((f) => {
        const q = faqQuery.trim().toLowerCase();
        return (
          f.question.toLowerCase().includes(q) ||
          f.answer.toLowerCase().includes(q)
        );
      })
    : faqs;

  const sectionItems: {
    id: HubSection;
    label: string;
    count: number | null;
    certified?: boolean;
  }[] = [
    {
      id: "guide",
      label: lang === "es" ? tf(lang, "Guide & SKUs") : "Guide & SKUs",
      count: activeSkus.length > 0 ? activeSkus.length : null,
    },
    ...(hub.resources.length > 0
      ? [
          {
            id: "resources" as const,
            label: lang === "es" ? "Recursos" : "Resources",
            count: hub.resources.length,
          },
        ]
      : []),
    ...(hasFaqsOrQa
      ? [
          {
            id: "faqs" as const,
            label: lang === "es" ? "Preguntas" : "Shopper FAQs",
            count: faqs.length > 0 ? faqs.length : null,
          },
        ]
      : []),
    ...(hasQuizOrCreds
      ? [
          {
            id: "quiz" as const,
            label: lang === "es" ? "Quiz y Certs" : "Quiz & Certs",
            count:
              !isCertified && quiz?.questions.length
                ? quiz.questions.length
                : null,
            certified: isCertified,
          },
        ]
      : []),
  ];

  const quizTotalSteps = quiz
    ? quiz.questions.length + (quiz.attestationText ? 1 : 0)
    : 0;
  const quizAnsweredSteps = quiz
    ? quiz.questions.filter((q) => answers[q.id] !== undefined).length +
      (quiz.attestationText && attested ? 1 : 0)
    : 0;
  const activeSectionIdx = Math.max(
    0,
    sectionItems.findIndex((item) => item.id === activeSection),
  );
  const progressFraction = isCertified
    ? 1
    : quizTotalSteps > 0 && quizAnsweredSteps > 0
      ? Math.max(0.15, Math.min(1, quizAnsweredSteps / quizTotalSteps))
      : sectionItems.length > 1
        ? (activeSectionIdx + 1) / sectionItems.length
        : 1;

  const cardSurface: CSSProperties = {
    border: `1px solid ${theme.cardBorder}`,
    background: theme.cardBg,
    borderRadius: theme.isLiquidDeath ? 0 : 14,
    padding: "18px 18px",
  };

  return shell(
    <>
      {fromOfflineCache ? (
        <div
          role="status"
          style={{
            marginTop: 16,
            padding: "10px 14px",
            borderRadius: 12,
            background: "rgba(180, 83, 9, 0.12)",
            border: "1px solid rgba(180, 83, 9, 0.35)",
            color: theme.text,
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span>Offline copy — saved on this phone while you have no signal.</span>
          <button
            type="button"
            onClick={() => void load()}
            style={{
              background: "transparent",
              border: "1px solid rgba(180, 83, 9, 0.45)",
              color: theme.text,
              borderRadius: 8,
              padding: "4px 10px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Refresh
          </button>
        </div>
      ) : null}

      <header style={{ padding: returnToJobs ? "20px 0 24px" : "44px 0 24px" }}>
        {returnToJobs ? (
          <div style={{ marginBottom: 16 }}>
            <button
              type="button"
              data-testid="training-hub-return-jobs-btn"
              onClick={returnToOpenShifts}
              className="spark-press"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                minHeight: 40,
                padding: "8px 14px",
                borderRadius: theme.isLiquidDeath ? 0 : 999,
                border: `1px solid ${theme.cardBorder}`,
                background: theme.cardBg,
                color: theme.text,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{lang === "es" ? "Volver a turnos abiertos" : "Return to open shifts"}</span>
            </button>
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 14,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={hub.brandName || "Brand"}
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
                style={{
                  width: 44,
                  height: 44,
                  objectFit: "contain",
                  borderRadius: 10,
                  padding: 6,
                  background: logoPlate === "dark" ? "#0A0B0D" : "#fff",
                  border: `1px solid ${theme.cardBorder}`,
                }}
              />
            ) : null}
            <div
              style={{
                fontFamily: MONO,
                fontSize: 10,
                letterSpacing: "0.24em",
                textTransform: "uppercase",
                color: theme.accent,
              }}
            >
              {hub.brandName || "Brand Ambassador"} · Brand Hub
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <FieldLangToggle dark={theme.isLiquidDeath} />
            {baStatus?.certified ? (
              <span
                style={{
                  fontFamily: MONO,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  padding: "5px 11px",
                  borderRadius: 999,
                  background: "rgba(22, 163, 74, 0.16)",
                  color: theme.isLiquidDeath ? "#86efac" : "#15803d",
                  border: "1px solid rgba(22, 163, 74, 0.4)",
                }}
              >
                {lang === "es" ? "Certificado" : "Certified"} · v{baStatus.quizVersion ?? quiz?.version ?? 1}
              </span>
            ) : null}
          </div>
        </div>

        <h1
          style={{
            fontFamily: theme.displayFont,
            fontSize: "clamp(30px, 8.2vw, 48px)",
            lineHeight: 1.02,
            margin: "0 0 12px",
            textWrap: "balance",
          }}
        >
          {hub.title}
        </h1>
        {hub.subtitle ? (
          <p
            style={{
              fontSize: 16.5,
              color: theme.secondary,
              margin: "0 0 14px",
              fontWeight: 600,
            }}
          >
            {hub.subtitle}
          </p>
        ) : null}
        {hub.intro ? (
          <p
            style={{
              fontSize: 15.5,
              lineHeight: 1.58,
              color: theme.description,
              margin: 0,
              maxWidth: "62ch",
            }}
          >
            {hub.intro}
          </p>
        ) : null}
      </header>

      {/* Sticky mobile section jump & progress bar */}
      <nav
        data-testid="training-hub-section-nav"
        aria-label="Brand Hub sections"
        className="sticky top-0 z-20"
        style={{
          margin: "0 -18px 20px",
          padding: "10px 18px 0",
          background: theme.isLiquidDeath
            ? "rgba(10, 10, 10, 0.94)"
            : "rgba(246, 246, 242, 0.94)",
          backdropFilter: "blur(8px)",
          borderBottom: `1px solid ${theme.cardBorder}`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            overflowX: "auto",
            paddingBottom: 10,
          }}
        >
          {sectionItems.map((item) => {
            const active =
              activeSection === item.id ||
              (item.id === "faqs" && activeTab === "faqs") ||
              (item.id === "quiz" && activeTab === "check");
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "location" : undefined}
                onClick={() => jumpToSection(item.id)}
                className="spark-press"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontFamily: MONO,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  padding: "8px 12px",
                  minHeight: 40,
                  borderRadius: theme.isLiquidDeath ? 0 : 8,
                  border: `1px solid ${active ? theme.accent : theme.cardBorder}`,
                  background: active ? theme.buttonBg : theme.cardBg,
                  color: active ? theme.buttonColor : theme.text,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                <span>{item.label}</span>
                {item.certified ? (
                  <span
                    data-testid="training-hub-nav-certified-badge"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      padding: "2px 6px",
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      background: active
                        ? theme.isLiquidDeath
                          ? "rgba(22, 163, 74, 0.2)"
                          : "rgba(134, 239, 172, 0.22)"
                        : "rgba(22, 163, 74, 0.16)",
                      color: active
                        ? theme.isLiquidDeath
                          ? "#15803d"
                          : "#86efac"
                        : theme.isLiquidDeath
                          ? "#86efac"
                          : "#15803d",
                    }}
                  >
                    <CheckCircle2 size={12} strokeWidth={2.3} aria-hidden="true" />
                    <span>{lang === "es" ? "Cert" : "Done"}</span>
                  </span>
                ) : item.count !== null ? (
                  <span
                    className="tab-num"
                    style={{
                      fontSize: 10.5,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: active
                        ? theme.isLiquidDeath
                          ? "rgba(10, 10, 10, 0.14)"
                          : "rgba(255, 255, 255, 0.18)"
                        : theme.isLiquidDeath
                          ? "rgba(244, 239, 227, 0.1)"
                          : "rgba(20, 22, 15, 0.07)",
                      color: active ? theme.buttonColor : theme.muted,
                    }}
                  >
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          style={{
            height: 2,
            width: "100%",
            background: theme.isLiquidDeath
              ? "rgba(244, 239, 227, 0.1)"
              : "rgba(20, 22, 15, 0.08)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: "100%",
              background: isCertified ? "#16a34a" : theme.accent,
              transform: `scaleX(${progressFraction})`,
              transformOrigin: "left",
              transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />
        </div>
      </nav>

      {/* TAB 1: GUIDE, TALKING POINTS, SKUS & TRAINING MEDIA */}
      {activeTab === "guide" ? (
        <div
          id="training-section-guide"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            scrollMarginTop: 84,
          }}
        >
          {kit && (kit.talkingPoints || kit.targetMsrp) ? (
            <section style={cardSurface} aria-label="Pitch and price">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 10,
                }}
              >
                <h2
                  style={{
                    fontFamily: theme.displayFont,
                    fontSize: 18,
                    margin: 0,
                  }}
                >
                  Key Talking Points
                </h2>
                {kit.targetMsrp ? (
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "4px 10px",
                      borderRadius: 999,
                      border: `1px solid ${theme.cardBorder}`,
                      color: theme.accent,
                    }}
                  >
                    Target MSRP ${kit.targetMsrp.replace(/^\$/, "")}
                  </span>
                ) : null}
              </div>
              {kit.talkingPoints ? (
                <p
                  style={{
                    margin: 0,
                    fontSize: 14.5,
                    lineHeight: 1.6,
                    color: theme.description,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {kit.talkingPoints}
                </p>
              ) : null}
            </section>
          ) : null}

          {toSafeEmbedSrc(kit?.idealSetupImageUrl) ? (
            <section style={cardSurface} aria-label="Ideal tasting table setup">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 10,
                }}
              >
                <h2
                  style={{
                    fontFamily: theme.displayFont,
                    fontSize: 18,
                    margin: 0,
                  }}
                >
                  Ideal Tasting Table Setup
                </h2>
                <span
                  style={{
                    fontFamily: MONO,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: `1px solid ${theme.cardBorder}`,
                    color: theme.accent,
                  }}
                >
                  Visual Blueprint
                </span>
              </div>
              <a
                href={toSafeEmbedSrc(kit?.idealSetupImageUrl) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open full-size Ideal Tasting Table Setup photo"
                style={{
                  display: "block",
                  borderRadius: theme.isLiquidDeath ? 0 : 12,
                  overflow: "hidden",
                  border: `1px solid ${theme.cardBorder}`,
                  textDecoration: "none",
                }}
              >
                <img
                  src={toSafeEmbedSrc(kit?.idealSetupImageUrl) ?? undefined}
                  alt={`Ideal tasting table setup for ${hub.brandName || "brand"}`}
                  style={{
                    display: "block",
                    width: "100%",
                    aspectRatio: "4 / 3",
                    objectFit: "cover",
                  }}
                />
              </a>
              {kit?.idealSetupNote ? (
                <p
                  style={{
                    margin: "10px 0 0",
                    fontSize: 13.5,
                    lineHeight: 1.55,
                    color: theme.description,
                  }}
                >
                  {kit.idealSetupNote}
                </p>
              ) : null}
            </section>
          ) : null}

          {activeSkus.length > 0 ? (
            <section style={cardSurface} aria-label="Active SKUs">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 12,
                }}
              >
                <h2
                  style={{
                    fontFamily: theme.displayFont,
                    fontSize: 18,
                    margin: 0,
                  }}
                >
                  Active SKUs (
                  {normalizedSkuQuery
                    ? `${filteredSkus.length} of ${activeSkus.length}`
                    : activeSkus.length}
                  )
                </h2>
              </div>
              {activeSkus.length >= 4 ? (
                <div className="relative" style={{ marginBottom: 12 }}>
                  <Search
                    size={15}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: theme.muted }}
                  />
                  <input
                    type="search"
                    data-testid="training-hub-sku-search-input"
                    aria-label={
                      lang === "es"
                        ? "Buscar productos, sabores o notas"
                        : "Search SKUs, flavors, or talking points"
                    }
                    value={skuQuery}
                    onChange={(e) => setSkuQuery(e.target.value)}
                    placeholder={
                      lang === "es"
                        ? "Buscar sabor, categoría o notas de producto…"
                        : "Search SKU, flavor, category, or talking points…"
                    }
                    className={STUDIO_INPUT_CLASS}
                    style={trainingInputStyle(theme, {
                      paddingLeft: 36,
                      paddingRight: skuQuery ? 38 : 12,
                    })}
                  />
                  {skuQuery ? (
                    <button
                      type="button"
                      aria-label="Clear SKU search"
                      onClick={() => setSkuQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-md border-0 bg-transparent cursor-pointer"
                      style={{ width: 32, height: 32, color: theme.muted }}
                    >
                      <X size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ) : null}
              {filteredSkus.length === 0 ? (
                <div
                  style={{
                    border: `1px dashed ${theme.cardBorder}`,
                    borderRadius: theme.isLiquidDeath ? 0 : 10,
                    padding: "14px 14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <p style={{ margin: 0, fontSize: 13.5, color: theme.muted }}>
                    No SKUs match &ldquo;{skuQuery.trim()}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSkuQuery("")}
                    className="spark-press"
                    style={{
                      fontFamily: MONO,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      padding: "8px 12px",
                      minHeight: 38,
                      borderRadius: theme.isLiquidDeath ? 0 : 8,
                      border: `1px solid ${theme.cardBorder}`,
                      background: theme.isLiquidDeath ? "#1a1918" : "#f6f6f2",
                      color: theme.text,
                      cursor: "pointer",
                    }}
                  >
                    Reset search
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
                    gap: 10,
                  }}
                >
                  {filteredSkus.map((sku) => (
                    <div
                      key={sku.id}
                      style={{
                        border: `1px solid ${theme.cardBorder}`,
                        borderRadius: theme.isLiquidDeath ? 0 : 10,
                        padding: 12,
                        display: "flex",
                        gap: 10,
                        alignItems: "flex-start",
                      }}
                    >
                      {sku.imageUrl ? (
                        <img
                          src={sku.imageUrl}
                          alt={sku.name}
                          style={{
                            width: 44,
                            height: 44,
                            objectFit: "contain",
                            borderRadius: 8,
                            flexShrink: 0,
                            background: "#fff",
                            padding: 2,
                          }}
                        />
                      ) : null}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 14, color: theme.text }}>
                          {sku.name}
                        </div>
                        {sku.category ? (
                          <div
                            style={{
                              fontFamily: MONO,
                              fontSize: 10.5,
                              color: theme.muted,
                              textTransform: "uppercase",
                              marginTop: 2,
                            }}
                          >
                            {sku.category}
                          </div>
                        ) : null}
                        {sku.description ? (
                          <p
                            style={{
                              margin: "4px 0 0",
                              fontSize: 12.5,
                              lineHeight: 1.45,
                              color: theme.description,
                            }}
                          >
                            {sku.description}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {hub.resources.length > 0 ? (
            <section
              id="training-section-resources"
              aria-label="Training resources"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                scrollMarginTop: 84,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "4px 2px 0",
                }}
              >
                <h2
                  style={{
                    fontFamily: theme.displayFont,
                    fontSize: 18,
                    margin: 0,
                  }}
                >
                  {lang === "es" ? tf(lang, "Training Resources") : "Resources"} (
                  {hub.resources.length})
                </h2>
              </div>
              <ul
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  margin: 0,
                  padding: 0,
                }}
              >
                {hub.resources.map((res, i) => (
                  <ResourceCard key={res.id} res={res} index={i} theme={theme} />
                ))}
              </ul>
            </section>
          ) : null}

          {hasQuizOrCreds ? (
            <div style={{ ...cardSurface, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {baStatus?.certified
                    ? "You're certified for this brand"
                    : "Done reviewing? Earn your Brand Certified badge"}
                </div>
                <div style={{ fontSize: 13, color: theme.muted, marginTop: 2 }}>
                  Takes under 2 minutes — instant feedback on every answer.
                </div>
              </div>
              <button
                type="button"
                onClick={() => jumpToSection("quiz")}
                style={{
                  fontFamily: MONO,
                  fontSize: 12,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: theme.buttonColor,
                  background: theme.buttonBg,
                  border: "none",
                  borderRadius: theme.isLiquidDeath ? 0 : 10,
                  padding: "11px 16px",
                  cursor: "pointer",
                  minHeight: 44,
                }}
              >
                {baStatus?.certified ? "View badge & credentials" : "Take Readiness Check →"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: SEARCHABLE SHOPPER FAQS & PRE-SHIFT AI BRAND COACH */}
      {activeTab === "faqs" ? (
        <div
          id="training-section-faqs"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            scrollMarginTop: 84,
          }}
        >
          {hub.aiQaAvailable ? (
            <section style={cardSurface} aria-label="Ask Brand AI">
              <h2
                style={{
                  fontFamily: theme.displayFont,
                  fontSize: 18,
                  margin: "0 0 6px",
                }}
              >
                Ask {hub.brandName || "Brand"} AI Coach
              </h2>
              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: theme.muted }}>
                Answered strictly from official {hub.brandName || "brand"} guides, FAQs, and product sheets.
              </p>
              <form onSubmit={(e) => void handleAskAi(e)} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="text"
                  value={qaInput}
                  onChange={(e) => setQaInput(e.target.value)}
                  placeholder="e.g. How much caffeine? Is it vegan? Target price?"
                  maxLength={300}
                  className={STUDIO_INPUT_CLASS}
                  style={trainingInputStyle(theme, { flex: "1 1 220px", width: "auto" })}
                />
                <button
                  type="submit"
                  disabled={qaBusy || qaInput.trim().length < 3}
                  style={{
                    fontFamily: MONO,
                    fontSize: 12,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: theme.buttonColor,
                    background: theme.buttonBg,
                    border: "none",
                    borderRadius: theme.isLiquidDeath ? 0 : 10,
                    padding: "11px 18px",
                    minHeight: 44,
                    cursor: qaBusy ? "wait" : "pointer",
                    opacity: qaBusy || qaInput.trim().length < 3 ? 0.6 : 1,
                  }}
                >
                  {qaBusy ? "Checking…" : "Ask"}
                </button>
              </form>
              {qaError ? (
                <p style={{ margin: "10px 0 0", fontSize: 13, color: "#ef4444" }}>
                  {qaError}
                </p>
              ) : null}
              {pitchCoach.supported ? (
                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 14,
                    borderTop: `1px solid ${theme.cardBorder}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 13.5 }}>
                        {lang === "es"
                          ? "Entrenador de Pitch en Vivo (Voz)"
                          : "Live Voice Pitch Coach"}
                      </strong>
                      <p style={{ margin: "2px 0 0", fontSize: 12.5, color: theme.muted }}>
                        {lang === "es"
                          ? "Practica responder objeciones reales de clientes antes de tu turno."
                          : "Practice answering realistic shopper questions aloud before your shift."}
                      </p>
                    </div>
                    {pitchCoach.status === "live" || pitchCoach.status === "connecting" ? (
                      <button
                        type="button"
                        onClick={() => {
                          pitchCoach.stop();
                        }}
                        style={{
                          fontFamily: MONO,
                          fontSize: 11.5,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          background: "#b91c1c",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: theme.isLiquidDeath ? 0 : 10,
                          padding: "9px 14px",
                          cursor: "pointer",
                        }}
                      >
                        {pitchCoach.status === "connecting" ? "Connecting…" : "End Session"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void pitchCoach.start(
                            `${apiOrigin()}/api/public/training/${encodeURIComponent(code)}/realtime-token`,
                            { lang },
                            {
                              greetingPrompt:
                                lang === "es"
                                  ? "Saluda brevemente al embajador y hazle tu primera pregunta como un cliente curioso en el pasillo."
                                  : "Greet the ambassador briefly and ask your first curious grocery shopper question.",
                            },
                          )
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontFamily: MONO,
                          fontSize: 11.5,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          color: theme.buttonColor,
                          background: theme.buttonBg,
                          border: "none",
                          borderRadius: theme.isLiquidDeath ? 0 : 10,
                          padding: "9px 14px",
                          minHeight: 40,
                          cursor: "pointer",
                        }}
                      >
                        <Mic size={13.5} strokeWidth={2} aria-hidden="true" />
                        <span>{lang === "es" ? "Practicar Pitch" : "Practice Pitch"}</span>
                      </button>
                    )}
                  </div>
                  {pitchCoach.turns.length > 0 ? (
                    <div
                      style={{
                        borderRadius: 10,
                        border: `1px solid ${theme.cardBorder}`,
                        padding: "8px 10px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        maxHeight: 160,
                        overflowY: "auto",
                        fontSize: 12.5,
                        lineHeight: 1.45,
                      }}
                    >
                      {pitchCoach.turns.slice(-6).map((t, idx) => (
                        <p key={idx} style={{ margin: 0 }}>
                          <strong>{t.role === "user" ? "You:" : "Coach:"}</strong> {t.text}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {pitchCoach.error ? (
                    <p style={{ margin: 0, fontSize: 12.5, color: "#ef4444" }}>
                      {pitchCoach.error}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {qaReply ? (
                <div
                  style={{
                    marginTop: 12,
                    padding: "12px 14px",
                    borderRadius: theme.isLiquidDeath ? 4 : 10,
                    border: `1px solid ${theme.cardBorder}`,
                    background: theme.isLiquidDeath ? "#141414" : "#fafaf8",
                  }}
                >
                  <div style={{ fontSize: 12, color: theme.muted, marginBottom: 4 }}>
                    Q: {qaReply.question}
                  </div>
                  <div style={{ fontSize: 14.5, lineHeight: 1.55, color: theme.text, fontWeight: 500 }}>
                    {qaReply.answer}
                  </div>
                  {qaReply.source ? (
                    <div style={{ fontFamily: MONO, fontSize: 10.5, color: theme.muted, marginTop: 6 }}>
                      Source: {qaReply.source}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {faqs.length > 0 ? (
            <section style={cardSurface} aria-label="Shopper FAQs">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  marginBottom: 12,
                  flexWrap: "wrap",
                }}
              >
                <h2 style={{ fontFamily: theme.displayFont, fontSize: 18, margin: 0 }}>
                  Shopper FAQ Guide ({faqs.length})
                </h2>
                <span style={{ fontFamily: MONO, fontSize: 11, color: theme.muted }}>
                  Available offline
                </span>
              </div>
              <div className="relative" style={{ marginBottom: 12 }}>
                <Search
                  size={15}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: theme.muted }}
                />
                <input
                  type="search"
                  aria-label="Search shopper FAQs"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  placeholder={tf(lang, "Search shopper FAQs…")}
                  className={STUDIO_INPUT_CLASS}
                  style={trainingInputStyle(theme, {
                    paddingLeft: 36,
                    paddingRight: faqQuery ? 38 : 12,
                  })}
                />
                {faqQuery ? (
                  <button
                    type="button"
                    aria-label="Clear FAQ search"
                    onClick={() => setFaqQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-md border-0 bg-transparent cursor-pointer"
                    style={{ width: 32, height: 32, color: theme.muted }}
                  >
                    <X size={15} strokeWidth={2} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {filteredFaqs.length === 0 ? (
                <div
                  style={{
                    border: `1px dashed ${theme.cardBorder}`,
                    borderRadius: theme.isLiquidDeath ? 0 : 10,
                    padding: "14px 14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <p style={{ margin: 0, fontSize: 13.5, color: theme.muted }}>
                    No FAQs match &ldquo;{faqQuery.trim()}&rdquo;. Try asking the Brand AI Coach above!
                  </p>
                  <button
                    type="button"
                    onClick={() => setFaqQuery("")}
                    className="spark-press"
                    style={{
                      fontFamily: MONO,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      padding: "8px 12px",
                      minHeight: 38,
                      borderRadius: theme.isLiquidDeath ? 0 : 8,
                      border: `1px solid ${theme.cardBorder}`,
                      background: theme.isLiquidDeath ? "#1a1918" : "#f6f6f2",
                      color: theme.text,
                      cursor: "pointer",
                    }}
                  >
                    Reset search
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {filteredFaqs.map((faq, idx) => (
                    <div
                      key={`${idx}-${faq.question.slice(0, 24)}`}
                      style={{
                        border: `1px solid ${theme.cardBorder}`,
                        borderRadius: theme.isLiquidDeath ? 0 : 10,
                        padding: "12px 14px",
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: theme.text }}>
                        {faq.question}
                      </div>
                      <p
                        style={{
                          margin: "5px 0 0",
                          fontSize: 14,
                          lineHeight: 1.55,
                          color: theme.description,
                        }}
                      >
                        {faq.answer}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: READINESS QUIZ, CERTIFICATION & COMPLIANCE CREDENTIALS */}
      {activeTab === "check" && quiz ? (
        <div
          id="training-section-quiz"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            scrollMarginTop: 84,
          }}
        >
          {baStatus?.certified || quizResult?.passed ? (
            <BaVerifiedCredentialCard
              ambassadorName={baName}
              brandName={hub.brandName}
              moduleTitle={hub.title}
              quizVersion={
                quizResult?.certification?.quizVersion ??
                baStatus?.quizVersion ??
                quiz.version
              }
              certifiedAt={
                quizResult?.certification?.certifiedAt ??
                baStatus?.certifiedAt ??
                null
              }
              expiresAt={
                quizResult?.certification?.expiresAt ??
                baStatus?.expiresAt ??
                null
              }
              scoreCorrect={quizResult?.passed ? quizResult.scoreCorrect : null}
              scoreTotal={quizResult?.passed ? quizResult.scoreTotal : null}
              scorePct={quizResult?.passed ? quizResult.scorePct : null}
              credentialId={quizResult?.certification?.uuid ?? null}
              theme={theme}
            />
          ) : null}

          <section style={cardSurface} aria-label="Your details">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <h2 style={{ fontFamily: theme.displayFont, fontSize: 18, margin: 0 }}>
                Your Info
              </h2>
              <button
                type="button"
                disabled={statusLoading || (!baEmail.trim() && !baPhone.trim())}
                onClick={() => void checkBaStatus(baEmail, baPhone)}
                style={{
                  fontFamily: MONO,
                  fontSize: 11,
                  minHeight: 44,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: `1px solid ${theme.cardBorder}`,
                  background: "transparent",
                  color: theme.text,
                  cursor: "pointer",
                }}
              >
                {statusLoading ? "Checking…" : "Check my status"}
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <label
                  htmlFor="training-ba-name"
                  style={{ fontSize: 12.5, fontWeight: 600, color: theme.text }}
                >
                  Full name *
                </label>
                <input
                  id="training-ba-name"
                  type="text"
                  value={baName}
                  onChange={(e) => setBaName(e.target.value)}
                  placeholder="Full name *"
                  autoComplete="name"
                  className={STUDIO_INPUT_CLASS}
                  style={trainingInputStyle(theme, { scrollMarginTop: 88 })}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <label
                  htmlFor="training-ba-email"
                  style={{ fontSize: 12.5, fontWeight: 600, color: theme.text }}
                >
                  Email
                </label>
                <input
                  id="training-ba-email"
                  type="email"
                  value={baEmail}
                  onChange={(e) => setBaEmail(e.target.value)}
                  placeholder="Email"
                  autoComplete="email"
                  className={STUDIO_INPUT_CLASS}
                  style={trainingInputStyle(theme, { scrollMarginTop: 88 })}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <label
                  htmlFor="training-ba-phone"
                  style={{ fontSize: 12.5, fontWeight: 600, color: theme.text }}
                >
                  10-digit cell
                </label>
                <input
                  id="training-ba-phone"
                  type="tel"
                  value={baPhone}
                  onChange={(e) => setBaPhone(e.target.value)}
                  placeholder="10-digit cell"
                  autoComplete="tel"
                  className={STUDIO_INPUT_CLASS}
                  style={trainingInputStyle(theme, { scrollMarginTop: 88 })}
                />
              </div>
            </div>
            {(baName || baEmail || baPhone) ? (
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    clearSavedIdentity();
                    setBaName("");
                    setBaEmail("");
                    setBaPhone("");
                    setBaStatus(null);
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: "6px 2px",
                    fontSize: 12,
                    fontWeight: 600,
                    color: theme.muted,
                    textDecoration: "underline",
                    cursor: "pointer",
                  }}
                >
                  Clear saved info
                </button>
              </div>
            ) : null}

            {baStatus ? (
              <div
                style={{
                  marginTop: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: `1px solid ${baStatus.certified ? "rgba(22,163,74,0.45)" : theme.cardBorder}`,
                  background: baStatus.certified
                    ? "rgba(22, 163, 74, 0.12)"
                    : theme.isLiquidDeath
                      ? "#141414"
                      : "#fafaf8",
                  fontSize: 13.5,
                }}
              >
                {baStatus.certified ? (
                  <strong>
                    Brand Certified (v{baStatus.quizVersion ?? quiz.version}) — you're ready for{" "}
                    {hub.brandName} shifts!
                  </strong>
                ) : baStatus.needsRecert ? (
                  <strong>
                    Re-certification needed — this brand updated to v{baStatus.currentVersion}.
                  </strong>
                ) : (
                  <span>Not certified yet — complete the quick check below.</span>
                )}
              </div>
            ) : null}
          </section>

          {quiz.questions.length > 0 || quiz.attestationText ? (
            <form onSubmit={(e) => void handleQuizSubmit(e)} style={{ ...cardSurface, display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <h2 style={{ fontFamily: theme.displayFont, fontSize: 19, margin: "0 0 4px" }}>
                  Brand Readiness Check (v{quiz.version})
                </h2>
                <p style={{ margin: 0, fontSize: 13.5, color: theme.muted }}>
                  Pass with {quiz.passingScorePct}% or higher to earn your verified{" "}
                  {hub.brandName} badge.
                </p>
              </div>

              {quiz.questions.map((q, idx) => {
                const graded = quizResult?.results.find((r) => r.questionId === q.id);
                return (
                  <fieldset
                    key={q.id}
                    id={`training-quiz-q-${q.id}`}
                    tabIndex={-1}
                    style={{
                      scrollMarginTop: 88,
                      border: `1px solid ${
                        graded
                          ? graded.isCorrect
                            ? "rgba(22,163,74,0.5)"
                            : "rgba(239,68,68,0.5)"
                          : theme.cardBorder
                      }`,
                      borderRadius: theme.isLiquidDeath ? 0 : 12,
                      padding: 14,
                      margin: 0,
                    }}
                  >
                    <legend style={{ fontWeight: 700, fontSize: 14.5, padding: "0 4px", color: theme.text }}>
                      {idx + 1}. {q.prompt}
                    </legend>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                      {q.choices.map((choice, cIdx) => {
                        const selected = answers[q.id] === cIdx;
                        return (
                          <label
                            key={`${q.id}-${cIdx}`}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              padding: "10px 12px",
                              borderRadius: 10,
                              border: `1px solid ${selected ? theme.accent : theme.cardBorder}`,
                              cursor: "pointer",
                              fontSize: 14,
                            }}
                          >
                            <input
                              type="radio"
                              name={`quiz-q-${q.id}`}
                              checked={selected}
                              onChange={() =>
                                setAnswers((prev) => ({ ...prev, [q.id]: cIdx }))
                              }
                            />
                            <span>{choice}</span>
                          </label>
                        );
                      })}
                    </div>
                    {graded ? (
                      <div
                        style={{
                          marginTop: 10,
                          fontSize: 13,
                          lineHeight: 1.45,
                          color: graded.isCorrect
                            ? theme.isLiquidDeath
                              ? "#86efac"
                              : "#15803d"
                            : theme.isLiquidDeath
                              ? "#fca5a5"
                              : "#b91c1c",
                        }}
                      >
                        <strong>
                          {graded.isCorrect
                            ? "Correct."
                            : `Correct answer: ${graded.correctChoice}.`}
                        </strong>{" "}
                        {graded.explanation}
                      </div>
                    ) : null}
                  </fieldset>
                );
              })}

              {quiz.attestationText ? (
                <label
                  htmlFor="training-quiz-attestation"
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: "12px 14px",
                    borderRadius: 10,
                    border: `1px solid ${theme.cardBorder}`,
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    cursor: "pointer",
                    scrollMarginTop: 88,
                  }}
                >
                  <input
                    id="training-quiz-attestation"
                    type="checkbox"
                    checked={attested}
                    onChange={(e) => setAttested(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>{quiz.attestationText}</span>
                </label>
              ) : null}

              {quizError ? (
                <p role="alert" style={{ margin: 0, fontSize: 13.5, color: "#ef4444", fontWeight: 600 }}>
                  {quizError}
                </p>
              ) : null}

              {quizResult ? (
                <div
                  role="status"
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    border: `1px solid ${quizResult.passed ? "rgba(22,163,74,0.5)" : "rgba(234,88,12,0.5)"}`,
                    background: quizResult.passed
                      ? "rgba(22,163,74,0.12)"
                      : "rgba(234,88,12,0.12)",
                    fontSize: 14,
                  }}
                >
                  {quizResult.passed ? (
                    <strong>
                      Passed ({quizResult.scoreCorrect}/{quizResult.scoreTotal} · {quizResult.scorePct}%) — your{" "}
                      {hub.brandName} Brand Certification is saved!
                    </strong>
                  ) : (
                    <strong>
                      Score: {quizResult.scoreCorrect}/{quizResult.scoreTotal} ({quizResult.scorePct}% — need{" "}
                      {quizResult.passingScorePct}%). Review the explanations above and retry!
                    </strong>
                  )}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={quizBusy}
                style={{
                  fontFamily: MONO,
                  fontSize: 12.5,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: theme.buttonColor,
                  background: theme.buttonBg,
                  border: "none",
                  borderRadius: theme.isLiquidDeath ? 0 : 10,
                  padding: "13px 20px",
                  minHeight: 46,
                  cursor: quizBusy ? "wait" : "pointer",
                  fontWeight: 700,
                }}
              >
                {quizBusy
                  ? "Checking answers…"
                  : quizResult && !quizResult.passed
                    ? "Retry Readiness Check"
                    : "Submit Readiness Check"}
              </button>
            </form>
          ) : null}

          {/* Compliance Credential Vault Upload */}
          <section style={cardSurface} aria-label="Compliance credentials">
            <h2 style={{ fontFamily: theme.displayFont, fontSize: 18, margin: "0 0 6px" }}>
              Compliance Credentials
            </h2>
            {quiz.requiredCredentials.length > 0 ? (
              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: theme.secondary, fontWeight: 600 }}>
                Required for {hub.brandName} shifts:{" "}
                {quiz.requiredCredentials.map((c) => c.label).join(", ")}
              </p>
            ) : (
              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: theme.muted }}>
                Upload your TABC/TIPS alcohol cert, food handler card, or ID once — Ignite verifies and tracks expiration for you.
              </p>
            )}

            {baStatus?.credentials?.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
                {baStatus.credentials.map((doc) => (
                  <div
                    key={doc.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 11px",
                      borderRadius: 10,
                      border: `1px solid ${theme.cardBorder}`,
                      fontSize: 13,
                      flexWrap: "wrap",
                    }}
                  >
                    <span>
                      <strong>{doc.title}</strong> ({doc.docTypeLabel})
                      {doc.expiresOn ? ` · exp ${doc.expiresOn}` : ""}
                    </span>
                    <span style={{ fontFamily: MONO, fontSize: 11, textTransform: "uppercase" }}>
                      {doc.verificationStatus}
                      {doc.expiryState !== "valid" ? ` · ${doc.expiryState.replace("_", " ")}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 10 }}>
              <select
                value={credType}
                onChange={(e) => setCredType(e.target.value)}
                aria-label="Credential type"
                className={STUDIO_INPUT_CLASS}
                style={trainingInputStyle(theme)}
              >
                {(quiz.availableCredentialTypes.length
                  ? quiz.availableCredentialTypes
                  : [
                      { docType: "alcohol_cert", label: "Alcohol Server Cert (TABC / TIPS)" },
                      { docType: "food_handler", label: "Food Handler Card" },
                      { docType: "government_id", label: "Government ID" },
                      { docType: "drivers_license", label: "Driver's License" },
                      { docType: "certification", label: "Other Certification" },
                    ]
                ).map((opt) => (
                  <option key={opt.docType} value={opt.docType}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={credTitle}
                onChange={(e) => setCredTitle(e.target.value)}
                placeholder="Label (optional, e.g. TX TABC)"
                className={STUDIO_INPUT_CLASS}
                style={trainingInputStyle(theme)}
              />
              <input
                type="date"
                value={credExpiresOn}
                onChange={(e) => setCredExpiresOn(e.target.value)}
                aria-label="Expiration date"
                className={STUDIO_INPUT_CLASS}
                style={trainingInputStyle(theme)}
              />
            </div>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: MONO,
                fontSize: 12,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: theme.buttonColor,
                background: theme.buttonBg,
                borderRadius: theme.isLiquidDeath ? 0 : 10,
                padding: "11px 18px",
                minHeight: 44,
                cursor: credUploading ? "wait" : "pointer",
                opacity: credUploading ? 0.65 : 1,
              }}
            >
              {credUploading ? "Uploading…" : "Upload Credential Photo / PDF"}
              <input
                type="file"
                accept="image/*,application/pdf,.heic,.heif"
                disabled={credUploading}
                onChange={(e) => void handleCredentialUpload(e)}
                style={{ display: "none" }}
              />
            </label>

            {credMsg ? (
              <p style={{ margin: "10px 0 0", fontSize: 13.5, color: "#16a34a", fontWeight: 600 }}>
                {credMsg}
              </p>
            ) : null}
            {credWarnings.length > 0 ? (
              <div
                style={{
                  marginTop: 8,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "rgba(217, 119, 6, 0.12)",
                  border: "1px solid rgba(217, 119, 6, 0.4)",
                  fontSize: 12.5,
                  color: "#b45309",
                  lineHeight: 1.5,
                }}
              >
                <strong>Quick check on your upload:</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {credWarnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {credErr ? (
              <p style={{ margin: "10px 0 0", fontSize: 13.5, color: "#ef4444", fontWeight: 600 }}>
                {credErr}
              </p>
            ) : null}
          </section>
        </div>
      ) : null}

      <footer
        style={{
          marginTop: 44,
          paddingTop: 22,
          borderTop: `1px solid ${theme.cardBorder}`,
          fontFamily: MONO,
          fontSize: 11,
          letterSpacing: "0.1em",
          color: theme.muted,
          lineHeight: 1.8,
        }}
      >
        <div>Questions? Text your Ignite contact.</div>
        <div>Ignite Productions · Spark</div>
      </footer>
    </>,
  );
}
