import React, { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileText,
  GraduationCap,
  Link2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { useAlertStore } from "@/store/alertStore";
import { BrandTrainingStudioQuery } from "@/api/queries/BrandTrainingStudioQueries";
import type { BrandTrainingStudioQueriesStudioQuery as StudioQueryType } from "@api/queries/__generated__/BrandTrainingStudioQueriesStudioQuery.graphql";
import {
  DeleteTrainingResourceMutation,
  DraftTrainingQuizWithAiMutation,
  SaveTrainingQuizQuestionsMutation,
  UpsertTrainingHubMutation,
  UpsertTrainingResourceMutation,
} from "@/api/mutations/BrandTrainingStudioMutations";
import type { BrandTrainingStudioMutationsUpsertHubMutation as UpsertHubType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsUpsertHubMutation.graphql";
import type { BrandTrainingStudioMutationsUpsertResourceMutation as UpsertResType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsUpsertResourceMutation.graphql";
import type { BrandTrainingStudioMutationsDeleteResourceMutation as DeleteResType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsDeleteResourceMutation.graphql";
import type { BrandTrainingStudioMutationsSaveQuizMutation as SaveQuizType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsSaveQuizMutation.graphql";
import type { BrandTrainingStudioMutationsDraftQuizAiMutation as DraftQuizType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsDraftQuizAiMutation.graphql";
import { uploadBrandAsset } from "./uploadBrandAsset";

const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-surface-2))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

type QuizDraft = {
  prompt: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
};

const ENFORCEMENT_OPTIONS = [
  { value: "off", label: "Off — no check prompt" },
  { value: "soft_nudge", label: "Soft nudge — show badge & reminder" },
  { value: "required_claim", label: "Required before claiming job-board shifts" },
  { value: "required_checkin", label: "Prompt before check-in (offline-safe)" },
];

export const TrainingStudioTab: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);

  const data = useLazyLoadQuery<StudioQueryType>(
    BrandTrainingStudioQuery,
    { tenantId },
    {
      fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only",
      fetchKey,
    },
  );
  const studio = data.brandTrainingStudio;

  const [commitHub, savingHub] = useMutation<UpsertHubType>(UpsertTrainingHubMutation);
  const [commitRes, savingRes] = useMutation<UpsertResType>(UpsertTrainingResourceMutation);
  const [commitDelRes, deletingRes] = useMutation<DeleteResType>(DeleteTrainingResourceMutation);
  const [commitQuiz, savingQuiz] = useMutation<SaveQuizType>(SaveTrainingQuizQuestionsMutation);
  const [commitAiQuiz, draftingQuiz] = useMutation<DraftQuizType>(DraftTrainingQuizWithAiMutation);

  // Hub settings draft
  const [title, setTitle] = useState(studio.title || `${studio.tenantName} Brand Hub`);
  const [subtitle, setSubtitle] = useState(studio.subtitle || "");
  const [intro, setIntro] = useState(studio.intro || "");
  const [isActive, setIsActive] = useState(studio.hubId ? studio.isActive : true);
  const [enforcementMode, setEnforcementMode] = useState(studio.enforcementMode || "soft_nudge");
  const [requiredCredentials, setRequiredCredentials] = useState<string[]>([
    ...studio.requiredCredentials,
  ]);
  const [passingScorePct, setPassingScorePct] = useState(String(studio.passingScorePct || 80));
  const [certValidDays, setCertValidDays] = useState(
    studio.certValidDays != null ? String(studio.certValidDays) : "",
  );
  const [attestationText, setAttestationText] = useState(studio.attestationText || "");
  const [bumpVersionOnQuizSave, setBumpVersionOnQuizSave] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [pendingDeleteResource, setPendingDeleteResource] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [confirmOverwriteQuiz, setConfirmOverwriteQuiz] = useState(false);

  // Add/edit resource draft
  const [resTitle, setResTitle] = useState("");
  const [resKind, setResKind] = useState<"pdf" | "video" | "link" | "page">("pdf");
  const [resUrl, setResUrl] = useState("");
  const [resMeta, setResMeta] = useState("");
  const [resDesc, setResDesc] = useState("");
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // Quiz questions draft
  const [questions, setQuestions] = useState<QuizDraft[]>(() =>
    studio.quizQuestions.map((q) => ({
      prompt: q.prompt,
      choices: [...q.choices],
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    })),
  );

  // Sync draft only when switching tenants or fresh studio hub loads
  const hydratedKeyRef = useRef<string>("");
  const studioKey = `${tenantId}:${studio.hubId ?? ""}:${studio.quizVersion}:${studio.resources.length}`;
  useEffect(() => {
    if (hydratedKeyRef.current === studioKey) return;
    hydratedKeyRef.current = studioKey;
    setTitle(studio.title || `${studio.tenantName} Brand Hub`);
    setSubtitle(studio.subtitle || "");
    setIntro(studio.intro || "");
    setIsActive(studio.hubId ? studio.isActive : true);
    setEnforcementMode(studio.enforcementMode || "soft_nudge");
    setRequiredCredentials([...studio.requiredCredentials]);
    setPassingScorePct(String(studio.passingScorePct || 80));
    setCertValidDays(studio.certValidDays != null ? String(studio.certValidDays) : "");
    setAttestationText(studio.attestationText || "");
    setQuestions(
      studio.quizQuestions.map((q) => ({
        prompt: q.prompt,
        choices: [...q.choices],
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      })),
    );
  }, [studioKey, studio]);

  const reload = () => setFetchKey((k) => k + 1);

  const handleSaveHub = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDays = certValidDays.trim() ? Number(certValidDays.trim()) : null;
    commitHub({
      variables: {
        input: {
          tenantId,
          title: title.trim() || `${studio.tenantName} Brand Hub`,
          subtitle: subtitle.trim(),
          intro: intro.trim(),
          isActive,
          ...(studio.canManageEnforcement
            ? { enforcementMode, requiredCredentials }
            : {}),
          passingScorePct: Math.max(50, Math.min(100, Number(passingScorePct) || 80)),
          attestationText: attestationText.trim(),
          certValidDays: parsedDays && Number.isFinite(parsedDays) ? Math.round(parsedDays) : null,
          clearCertValidDays: !certValidDays.trim(),
        },
      },
      onCompleted: (res) => {
        if (!res.upsertTrainingHub.success) {
          showAlert(res.upsertTrainingHub.message || "Could not save Training Hub.", "error");
          return;
        }
        showAlert(res.upsertTrainingHub.message || "Training Hub saved.", "success");
        reload();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleUploadResourceFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAsset(true);
    try {
      const uploaded = await uploadBrandAsset(file, tenantId);
      setResUrl(uploaded.url);
      if (!resTitle.trim()) {
        setResTitle(uploaded.filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
      }
      if (uploaded.inferredKind === "pdf" || uploaded.inferredKind === "video") {
        setResKind(uploaded.inferredKind);
      } else {
        setResKind("link");
      }
      showAlert("File uploaded — click Add resource to publish it to the hub.", "success");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Upload failed.", "error");
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleAddResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim() || !resUrl.trim()) {
      showAlert("Add a title and upload a file or paste a URL.", "error");
      return;
    }
    commitRes({
      variables: {
        input: {
          tenantId,
          kind: resKind,
          title: resTitle.trim(),
          description: resDesc.trim(),
          url: resUrl.trim(),
          metaLabel: resMeta.trim(),
          order: studio.resources.length,
          published: true,
        },
      },
      onCompleted: (res) => {
        if (!res.upsertTrainingResource.success) {
          showAlert(res.upsertTrainingResource.message, "error");
          return;
        }
        setResTitle("");
        setResUrl("");
        setResMeta("");
        setResDesc("");
        showAlert("Training resource added.", "success");
        reload();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleDeleteResource = (resourceId: string) => {
    commitDelRes({
      variables: { tenantId, resourceId },
      onCompleted: (res) => {
        setPendingDeleteResource(null);
        if (!res.deleteTrainingResource.success) {
          showAlert(res.deleteTrainingResource.message, "error");
          return;
        }
        showAlert("Resource removed.", "success");
        reload();
      },
      onError: (err) => {
        setPendingDeleteResource(null);
        showAlert(err.message, "error");
      },
    });
  };

  const runGenerateQuizAi = () => {
    setConfirmOverwriteQuiz(false);
    commitAiQuiz({
      variables: { tenantId },
      onCompleted: (res) => {
        const out = res.draftTrainingQuizWithAi;
        if (!out.success) {
          showAlert(out.message || "Could not draft quiz right now.", "error");
          return;
        }
        setQuestions(
          out.questions.map((q) => ({
            prompt: q.prompt,
            choices: [...q.choices],
            correctIndex: q.correctIndex,
            explanation: q.explanation,
          })),
        );
        if (out.attestationText && !attestationText.trim()) {
          setAttestationText(out.attestationText);
        }
        showAlert(
          "Drafted quiz from your brand docs & FAQs — review and click Save readiness check.",
          "success",
        );
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleGenerateQuizAi = () => {
    if (questions.length > 0) {
      setConfirmOverwriteQuiz(true);
      return;
    }
    runGenerateQuizAi();
  };

  const handleSaveQuiz = () => {
    commitQuiz({
      variables: {
        input: {
          tenantId,
          questions: questions.map((q) => ({
            prompt: q.prompt.trim(),
            choices: q.choices.map((c) => c.trim()).filter(Boolean),
            correctIndex: q.correctIndex,
            explanation: q.explanation.trim(),
          })),
          attestationText: attestationText.trim(),
          passingScorePct: Math.max(50, Math.min(100, Number(passingScorePct) || 80)),
          bumpQuizVersion: bumpVersionOnQuizSave,
        },
      },
      onCompleted: (res) => {
        if (!res.saveTrainingQuizQuestions.success) {
          showAlert(res.saveTrainingQuizQuestions.message, "error");
          return;
        }
        setBumpVersionOnQuizSave(false);
        showAlert(res.saveTrainingQuizQuestions.message, "success");
        reload();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const toggleCredential = (docType: string) => {
    setRequiredCredentials((prev) =>
      prev.includes(docType) ? prev.filter((c) => c !== docType) : [...prev, docType],
    );
  };

  const handleCopyHubUrl = () => {
    if (!studio.publicUrl) return;
    void navigator.clipboard?.writeText(studio.publicUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Live Hub Link & Stats Strip */}
      <div className="spark-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <GraduationCap size={17} strokeWidth={1.85} />
            <span className="text-sm font-semibold">
              Public BA Brand Hub
            </span>
            {studio.code ? (
              <span className="chip chip-sm chip-lime mono">{studio.code}</span>
            ) : (
              <span className="chip chip-sm chip-muted">Not minted yet — save below to activate</span>
            )}
            <span className="chip chip-sm chip-muted tab-num">
              v{studio.quizVersion} · {studio.certifiedCount} certified
              {studio.needsRecertCount > 0 ? ` · ${studio.needsRecertCount} re-cert` : ""}
            </span>
          </div>
          {studio.publicUrl ? (
            <p className="text-xs mono truncate" style={{ color: "var(--spark-text-meta)" }}>
              {studio.publicUrl}
            </p>
          ) : (
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Automatically combines your Brand Kit talking points, SKUs, Shopper FAQs, AI Brand Coach, training media, and readiness quiz.
            </p>
          )}
        </div>
        {studio.publicUrl ? (
          <div className="flex items-center gap-2">
            <SparkGhostButton onClick={handleCopyHubUrl}>
              {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
              {copiedUrl ? "Copied" : "Copy link"}
            </SparkGhostButton>
            <a
              href={studio.publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold no-underline"
              style={FIELD_STYLE}
            >
              Preview BA view
              <ExternalLink size={13} />
            </a>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Hub Details, Enforcement & Training Media */}
        <div className="lg:col-span-6 space-y-6">
          <form onSubmit={handleSaveHub} className="spark-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Hub settings &amp; readiness policy</h2>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  style={{ accentColor: "var(--spark-lime)" }}
                />
                Hub live
              </label>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                Hub title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                Subtitle
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Talking points, shopper FAQs, training media & readiness check"
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                Welcome intro
              </label>
              <textarea
                rows={3}
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                  Passing score (%)
                </label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={passingScorePct}
                  onChange={(e) => setPassingScorePct(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-sm tab-num"
                  style={FIELD_STYLE}
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                  Re-certify after (days, optional)
                </label>
                <input
                  type="number"
                  min={7}
                  max={730}
                  value={certValidDays}
                  onChange={(e) => setCertValidDays(e.target.value)}
                  placeholder="Blank = valid until version bump"
                  className="w-full rounded-xl px-3 py-2 text-sm tab-num"
                  style={FIELD_STYLE}
                />
              </div>
            </div>

            {studio.canManageEnforcement ? (
              <div className="space-y-3 pt-2" style={{ borderTop: "1px solid var(--spark-border)" }}>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                    Enforcement mode (Ignite ops)
                  </label>
                  <select
                    value={enforcementMode}
                    onChange={(e) => setEnforcementMode(e.target.value)}
                    className="w-full rounded-xl px-3 py-2 text-sm"
                    style={FIELD_STYLE}
                  >
                    {ENFORCEMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                    Required compliance credentials
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {studio.availableCredentials.map((cred) => {
                      const active = requiredCredentials.includes(cred.docType);
                      return (
                        <button
                          key={cred.docType}
                          type="button"
                          onClick={() => toggleCredential(cred.docType)}
                          className={`chip chip-sm cursor-pointer ${active ? "chip-lime" : "chip-muted"}`}
                        >
                          <ShieldCheck size={12} />
                          {cred.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end">
              <SparkPrimaryButton type="submit" disabled={savingHub}>
                {savingHub ? "Saving…" : "Save hub settings"}
              </SparkPrimaryButton>
            </div>
          </form>

          {/* Training Media & Guides CRUD */}
          <section className="spark-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                Training media &amp; guides ({studio.resources.length})
              </h2>
            </div>

            {studio.resources.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                No training videos, decks, or PDFs uploaded yet. Upload a PDF/video or paste a YouTube/Vimeo link below.
              </p>
            ) : (
              <ul className="space-y-2 list-none p-0 m-0">
                {studio.resources.map((res) => (
                  <li
                    key={res.id}
                    className="rounded-xl p-3 flex items-start justify-between gap-3"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="min-w-0 flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0" style={{ color: "var(--spark-text-secondary)" }}>
                        {res.kind === "video" ? (
                          <Video size={15} />
                        ) : res.kind === "pdf" ? (
                          <FileText size={15} />
                        ) : (
                          <Link2 size={15} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <a
                            href={res.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-semibold hover:underline truncate"
                          >
                            {res.title}
                          </a>
                          <span className="chip chip-sm chip-muted uppercase">{res.kind}</span>
                          {res.metaLabel ? (
                            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                              {res.metaLabel}
                            </span>
                          ) : null}
                        </div>
                        {res.description ? (
                          <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                            {res.description}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={deletingRes}
                      onClick={() =>
                        setPendingDeleteResource({ id: res.id, title: res.title })
                      }
                      aria-label={`Remove ${res.title}`}
                      className="p-1.5 rounded-lg cursor-pointer opacity-70 hover:opacity-100"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={handleAddResource}
              className="rounded-xl p-4 space-y-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                  Add PDF, video, or guide
                </span>
                <label
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                  style={FIELD_STYLE}
                >
                  <Upload size={13} />
                  {uploadingAsset ? "Uploading…" : "Upload PDF / video / image"}
                  <input
                    type="file"
                    accept="application/pdf,image/*,video/*"
                    disabled={uploadingAsset}
                    onChange={(e) => void handleUploadResourceFile(e)}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="Title (e.g. Brand Sampling Deck)"
                  className="sm:col-span-2 rounded-lg px-2.5 py-2 text-sm"
                  style={FIELD_STYLE}
                />
                <select
                  value={resKind}
                  onChange={(e) =>
                    setResKind(e.target.value as "pdf" | "video" | "link" | "page")
                  }
                  className="rounded-lg px-2.5 py-2 text-sm"
                  style={FIELD_STYLE}
                >
                  <option value="pdf">PDF</option>
                  <option value="video">Video</option>
                  <option value="page">Guide</option>
                  <option value="link">Link</option>
                </select>
              </div>
              <input
                type="text"
                value={resUrl}
                onChange={(e) => setResUrl(e.target.value)}
                placeholder="Paste URL (YouTube, Vimeo, Drive, PDF) or upload above"
                className="w-full rounded-lg px-2.5 py-2 text-sm"
                style={FIELD_STYLE}
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={resMeta}
                  onChange={(e) => setResMeta(e.target.value)}
                  placeholder="Badge (e.g. 5 min, 12 pages)"
                  className="rounded-lg px-2.5 py-2 text-sm"
                  style={FIELD_STYLE}
                />
                <input
                  type="text"
                  value={resDesc}
                  onChange={(e) => setResDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="sm:col-span-2 rounded-lg px-2.5 py-2 text-sm"
                  style={FIELD_STYLE}
                />
              </div>
              <div className="flex justify-end">
                <SparkPrimaryButton type="submit" disabled={savingRes || uploadingAsset}>
                  <Plus size={14} />
                  {savingRes ? "Adding…" : "Add resource"}
                </SparkPrimaryButton>
              </div>
            </form>
          </section>
        </div>

        {/* Right: Readiness Check Quiz Builder & AI Quiz Generator */}
        <div className="lg:col-span-6 space-y-6">
          <section className="spark-card p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  Readiness Check Quiz (v{studio.quizVersion})
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                  3–5 quick questions + compliance pledge BAs pass on /training/<code>{studio.code || "..."}</code> to earn their Brand Certified badge.
                </p>
              </div>
              <SparkGhostButton onClick={handleGenerateQuizAi} disabled={draftingQuiz}>
                <BookOpen size={14} strokeWidth={1.65} />
                {draftingQuiz ? "Drafting…" : "Generate Quiz with AI"}
              </SparkGhostButton>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                Compliance attestation checkbox
              </label>
              <textarea
                rows={2}
                value={attestationText}
                onChange={(e) => setAttestationText(e.target.value)}
                placeholder="e.g. I reviewed the brand guide and agree never to make unapproved medical claims or serve underage shoppers."
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={FIELD_STYLE}
              />
            </div>

            <div className="space-y-3">
              {questions.length === 0 ? (
                <p className="text-xs py-2" style={{ color: "var(--spark-text-meta)" }}>
                  No questions yet. Click <strong>Generate Quiz with AI</strong> or add questions manually below.
                </p>
              ) : (
                questions.map((q, qIdx) => (
                  <div
                    key={qIdx}
                    className="rounded-xl p-4 space-y-2.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--spark-text-secondary)" }}>
                        Question {qIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuestions((prev) => prev.filter((_, i) => i !== qIdx))
                        }
                        className="text-xs inline-flex items-center gap-1 cursor-pointer"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    </div>

                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((row, i) =>
                            i === qIdx ? { ...row, prompt: e.target.value } : row,
                          ),
                        )
                      }
                      placeholder="Question prompt…"
                      className="w-full rounded-lg px-2.5 py-2 text-sm font-medium"
                      style={FIELD_STYLE}
                    />

                    <div className="space-y-1.5">
                      {q.choices.map((choice, cIdx) => (
                        <div key={cIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${qIdx}`}
                            checked={q.correctIndex === cIdx}
                            onChange={() =>
                              setQuestions((prev) =>
                                prev.map((row, i) =>
                                  i === qIdx ? { ...row, correctIndex: cIdx } : row,
                                ),
                              )
                            }
                            aria-label={`Mark choice ${cIdx + 1} correct`}
                            style={{ accentColor: "var(--spark-lime)" }}
                          />
                          <input
                            type="text"
                            value={choice}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((row, i) =>
                                  i === qIdx
                                    ? {
                                        ...row,
                                        choices: row.choices.map((c, ci) =>
                                          ci === cIdx ? e.target.value : c,
                                        ),
                                      }
                                    : row,
                                ),
                              )
                            }
                            placeholder={`Choice ${cIdx + 1}`}
                            className="flex-1 rounded-lg px-2.5 py-1.5 text-sm"
                            style={FIELD_STYLE}
                          />
                        </div>
                      ))}
                      {q.choices.length < 4 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setQuestions((prev) =>
                              prev.map((row, i) =>
                                i === qIdx
                                  ? { ...row, choices: [...row.choices, ""] }
                                  : row,
                              ),
                            )
                          }
                          className="text-xs underline cursor-pointer"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          + Add choice
                        </button>
                      ) : null}
                    </div>

                    <input
                      type="text"
                      value={q.explanation}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((row, i) =>
                            i === qIdx ? { ...row, explanation: e.target.value } : row,
                          ),
                        )
                      }
                      placeholder="Instant corrective explanation shown if a BA misses this…"
                      className="w-full rounded-lg px-2.5 py-1.5 text-xs"
                      style={FIELD_STYLE}
                    />
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <SparkGhostButton
                onClick={() =>
                  setQuestions((prev) => [
                    ...prev,
                    { prompt: "", choices: ["", "", ""], correctIndex: 0, explanation: "" },
                  ])
                }
                disabled={questions.length >= 12}
              >
                <Plus size={14} /> Add question
              </SparkGhostButton>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bumpVersionOnQuizSave}
                    onChange={(e) => setBumpVersionOnQuizSave(e.target.checked)}
                    style={{ accentColor: "var(--spark-lime)" }}
                  />
                  Bump to v{studio.quizVersion + 1} (flag re-cert)
                </label>
                <SparkPrimaryButton onClick={handleSaveQuiz} disabled={savingQuiz}>
                  {savingQuiz ? "Saving…" : "Save readiness check"}
                </SparkPrimaryButton>
              </div>
            </div>
          </section>
        </div>
      </div>

      {pendingDeleteResource ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="Training media"
            title={`Remove "${pendingDeleteResource.title}"?`}
            body="Ambassadors will no longer see this guide on the public Brand Hub. You can re-upload it at any time."
            confirmLabel="Remove resource"
            busy={deletingRes}
            onConfirm={() => handleDeleteResource(pendingDeleteResource.id)}
            onCancel={() => setPendingDeleteResource(null)}
          />
        </Suspense>
      ) : null}

      {confirmOverwriteQuiz ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="AI quiz draft"
            title="Replace current quiz questions?"
            body={`Drafting a new quiz with AI will replace your ${questions.length} current question${questions.length === 1 ? "" : "s"} in the editor. Live certifications stay unchanged until you click Save readiness check.`}
            confirmLabel="Replace draft"
            busy={draftingQuiz}
            onConfirm={runGenerateQuizAi}
            onCancel={() => setConfirmOverwriteQuiz(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default TrainingStudioTab;
