import React, { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useMutation } from "react-relay/hooks";
import { FileEdit, Globe, Info, Plus, Trash2, Upload } from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { useAlertStore } from "@/store/alertStore";
import { ProposeBrandKitUpdateMutation } from "@/api/mutations/BrandKitMutations";
import type { BrandKitMutationsProposeMutation as ProposeMutationType } from "@api/mutations/__generated__/BrandKitMutationsProposeMutation.graphql";
import { DraftBrandKitWithAiMutation } from "@/api/mutations/BrandTrainingStudioMutations";
import type { BrandTrainingStudioMutationsDraftKitAiMutation as DraftKitAiType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsDraftKitAiMutation.graphql";
import type { BrandKitQuery as BrandKitQueryType } from "@api/queries/__generated__/BrandKitQuery.graphql";
import { uploadBrandAsset } from "./uploadBrandAsset";
import {
  MAX_PREP_LINKS,
  MAX_SHOPPER_FAQS,
  MAX_SUMMARY_NOTE_CHARS,
  MAX_TALKING_POINTS_CHARS,
  parseAndNormalizeMsrp,
  validateBrandKitProposalDraft,
  type BrandKitFaqDraft,
  type BrandKitPrepLinkDraft,
} from "./brandKitHelpers";

type BrandKitData = BrandKitQueryType["response"]["brandKit"];

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-surface-2))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

export const ProposeBrandKitSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brandKit: BrandKitData;
  onSubmitted: () => void;
}> = ({ open, onOpenChange, brandKit, onSubmitted }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitPropose, inFlight] = useMutation<ProposeMutationType>(
    ProposeBrandKitUpdateMutation,
  );
  const [commitDraftAi, draftingAi] = useMutation<DraftKitAiType>(
    DraftBrandKitWithAiMutation,
  );

  const [talkingPoints, setTalkingPoints] = useState("");
  const [targetMsrp, setTargetMsrp] = useState("");
  const [clearTargetMsrp, setClearTargetMsrp] = useState(false);
  const [shopperFaqs, setShopperFaqs] = useState<BrandKitFaqDraft[]>([]);
  const [prepLinks, setPrepLinks] = useState<BrandKitPrepLinkDraft[]>([]);
  const [summaryNote, setSummaryNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [draftingWebsite, setDraftingWebsite] = useState(false);
  const [websiteMeta, setWebsiteMeta] = useState<{
    suggestedSkus: string[];
    competitors: string[];
  } | null>(null);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const opening = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!opening) return;
    setTalkingPoints(brandKit.talkingPoints ?? "");
    setTargetMsrp(brandKit.targetMsrp ?? "");
    setClearTargetMsrp(false);
    setShopperFaqs(
      brandKit.shopperFaqs.map((f) => ({
        question: f.question,
        answer: f.answer,
      })),
    );
    setPrepLinks(
      brandKit.prepLinks.map((l) => ({
        label: l.label,
        kind: l.kind,
        url: l.url,
        note: l.note ?? "",
      })),
    );
    setSummaryNote("");
    setErrorMsg(null);
    setWebsiteMeta(null);
  }, [open, brandKit]);

  const handleDraftFromWebsite = async () => {
    const cleanUrl = websiteUrl.trim();
    if (!cleanUrl || draftingWebsite) return;
    setErrorMsg(null);
    setDraftingWebsite(true);
    try {
      const res = await executeAuthenticatedGraphQL<{
        draftBrandKitFromWebsite?: {
          success: boolean;
          message: string;
          talkingPoints: string;
          targetMsrp: string | null;
          shopperFaqs: Array<{ question: string; answer: string }>;
          suggestedSkus: string[];
          competitors: string[];
        } | null;
      }>(
        `mutation DraftBrandKitFromWebsite($websiteUrl: String!, $brandName: String, $tenantId: ID) {
          draftBrandKitFromWebsite(websiteUrl: $websiteUrl, brandName: $brandName, tenantId: $tenantId) {
            success message talkingPoints targetMsrp
            shopperFaqs { question answer }
            suggestedSkus competitors
          }
        }`,
        {
          websiteUrl: cleanUrl,
          brandName: brandKit.tenantName,
          tenantId: brandKit.tenantId,
        },
        { operationKind: "mutation" },
      );
      const out = res.data?.draftBrandKitFromWebsite;
      if (!out?.success) {
        setErrorMsg(out?.message || "Could not draft from that website URL.");
        return;
      }
      if (out.talkingPoints.trim()) {
        setTalkingPoints(out.talkingPoints);
      }
      if (out.targetMsrp && !targetMsrp.trim()) {
        setTargetMsrp(out.targetMsrp);
        setClearTargetMsrp(false);
      }
      if (out.shopperFaqs.length > 0) {
        setShopperFaqs((prev) => {
          const seen = new Set(prev.map((f) => f.question.trim().toLowerCase()));
          const merged = [...prev];
          for (const row of out.shopperFaqs) {
            if (merged.length >= MAX_SHOPPER_FAQS) break;
            if (!seen.has(row.question.trim().toLowerCase())) {
              seen.add(row.question.trim().toLowerCase());
              merged.push({ question: row.question, answer: row.answer });
            }
          }
          return merged;
        });
      }
      setWebsiteMeta({
        suggestedSkus: out.suggestedSkus ?? [],
        competitors: out.competitors ?? [],
      });
      showAlert("Drafted Brand Kit from website — review and edit before submitting.", "success");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Website AI draft failed.");
    } finally {
      setDraftingWebsite(false);
    }
  };

  const handleDraftWithAi = () => {
    setErrorMsg(null);
    commitDraftAi({
      variables: { tenantId: brandKit.tenantId },
      onCompleted: (res) => {
        const out = res.draftBrandKitWithAi;
        if (!out.success) {
          setErrorMsg(out.message || "Could not draft from brand materials.");
          return;
        }
        if (out.talkingPoints.trim()) {
          setTalkingPoints(out.talkingPoints);
        }
        if (out.shopperFaqs.length > 0) {
          setShopperFaqs((prev) => {
            const seen = new Set(prev.map((f) => f.question.trim().toLowerCase()));
            const merged = [...prev];
            for (const row of out.shopperFaqs) {
              if (merged.length >= MAX_SHOPPER_FAQS) break;
              if (!seen.has(row.question.trim().toLowerCase())) {
                seen.add(row.question.trim().toLowerCase());
                merged.push({ question: row.question, answer: row.answer });
              }
            }
            return merged;
          });
        }
        showAlert("Drafted talking points & FAQs from your brand docs — review before submitting.", "success");
      },
      onError: (err) => setErrorMsg(err.message || "AI draft failed."),
    });
  };

  const handleUploadPrepFile = async (
    idx: number,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingIdx(idx);
    setErrorMsg(null);
    try {
      const uploaded = await uploadBrandAsset(file, brandKit.tenantId);
      setPrepLinks((prev) =>
        prev.map((item, i) =>
          i === idx
            ? {
                ...item,
                url: uploaded.url,
                kind:
                  uploaded.inferredKind === "pdf" || uploaded.inferredKind === "image"
                    ? uploaded.inferredKind
                    : "link",
                label:
                  item.label.trim() ||
                  uploaded.filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
              }
            : item,
        ),
      );
      showAlert("File uploaded to Brand Kit.", "success");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingIdx(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateBrandKitProposalDraft({
      talkingPoints,
      targetMsrp,
      clearTargetMsrp,
      shopperFaqs,
      prepLinks,
      summaryNote,
    });
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);

    const normalizedMsrp =
      clearTargetMsrp || !targetMsrp.trim()
        ? null
        : parseAndNormalizeMsrp(targetMsrp);

    commitPropose({
      variables: {
        input: {
          tenantId: brandKit.tenantId,
          proposedTalkingPoints: talkingPoints.trim(),
          proposedTargetMsrp: normalizedMsrp,
          clearTargetMsrp,
          proposedShopperFaqs: shopperFaqs.map((f) => ({
            question: f.question.trim(),
            answer: f.answer.trim(),
          })),
          proposedPrepLinks: prepLinks.map((l) => ({
            label: l.label.trim(),
            kind: l.kind.trim().toLowerCase() || "pdf",
            url: l.url.trim(),
            note: (l.note ?? "").trim() || null,
          })),
          summaryNote: summaryNote.trim() || null,
        },
      },
      onCompleted: (res) => {
        const result = res.proposeBrandKitUpdate;
        if (!result.success) {
          setErrorMsg(result.message || "Could not submit Brand Kit proposal.");
          return;
        }
        showAlert(
          result.message || "Brand Kit update submitted for Ignite review.",
          "success",
        );
        onSubmitted();
        onOpenChange(false);
      },
      onError: (errObj) => {
        setErrorMsg(errObj.message || "Could not submit Brand Kit proposal.");
      },
    });
  };

  return (
    <SparkSheet
      open={open}
      onOpenChange={(next) => {
        if (!next && inFlight) return;
        onOpenChange(next);
      }}
      dismissDisabled={inFlight}
      side="right"
      size="lg"
      title="Propose Brand Kit update"
      eyebrow={`${brandKit.tenantName} · Review queue`}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div
          className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <span className="flex items-start gap-2 min-w-0 flex-1">
            <Info size={15} strokeWidth={1.85} className="shrink-0 mt-0.5" />
            <span>
              Submitted updates stay in review and do not change what ambassadors
              see until approved by Ignite.
            </span>
          </span>
          <button
            type="button"
            disabled={draftingAi}
            onClick={handleDraftWithAi}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
            style={FIELD_STYLE}
          >
            <FileEdit size={13} strokeWidth={1.65} />
            {draftingAi ? "Drafting…" : "Draft FAQs & Pitch with AI"}
          </button>
        </div>

        {/* 1-Click Draft from Website URL (OpenAI Responses web_search) */}
        <div
          className="rounded-xl p-3 space-y-2 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--spark-text)" }}>
            <Globe size={13} />
            <span>Auto-build from brand website URL</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://yourbrand.com"
              aria-label="Brand website URL for AI draft"
              className="flex-1 min-w-[200px] rounded-lg px-2.5 py-1.5 text-xs"
              style={FIELD_STYLE}
            />
            <button
              type="button"
              disabled={draftingWebsite || !websiteUrl.trim()}
              onClick={() => void handleDraftFromWebsite()}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              <FileEdit size={12} strokeWidth={1.65} />
              {draftingWebsite ? "Researching…" : "Draft from Website"}
            </button>
          </div>
          {websiteMeta && (websiteMeta.suggestedSkus.length > 0 || websiteMeta.competitors.length > 0) ? (
            <div className="space-y-1 pt-1" style={{ color: "var(--spark-text-meta)" }}>
              {websiteMeta.suggestedSkus.length > 0 ? (
                <p className="m-0">
                  <strong>Detected SKUs:</strong> {websiteMeta.suggestedSkus.join(", ")}
                </p>
              ) : null}
              {websiteMeta.competitors.length > 0 ? (
                <p className="m-0">
                  <strong>Shelf competitors:</strong> {websiteMeta.competitors.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Target MSRP */}
        <div className="space-y-2">
          <label
            htmlFor="brand-kit-msrp"
            className="block text-xs font-semibold uppercase tracking-wide"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Target MSRP (USD)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              id="brand-kit-msrp"
              type="text"
              inputMode="decimal"
              value={targetMsrp}
              disabled={clearTargetMsrp}
              onChange={(e) => setTargetMsrp(e.target.value)}
              placeholder="e.g. 4.99"
              className="rounded-xl px-3 py-2 text-sm w-40 disabled:opacity-50 tab-num"
              style={FIELD_STYLE}
            />
            <label
              className="inline-flex items-center gap-2 text-xs cursor-pointer"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <input
                type="checkbox"
                checked={clearTargetMsrp}
                onChange={(e) => {
                  const next = e.target.checked;
                  setClearTargetMsrp(next);
                  if (next) setTargetMsrp("");
                }}
                style={{ accentColor: "var(--spark-lime)" }}
              />
              Clear MSRP
            </label>
          </div>
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Promo or everyday retail price ambassadors reference on shelf.
          </p>
        </div>

        {/* Talking points */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="brand-kit-talking-points"
              className="block text-xs font-semibold uppercase tracking-wide"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Field talking points
            </label>
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {talkingPoints.length}/{MAX_TALKING_POINTS_CHARS}
            </span>
          </div>
          <textarea
            id="brand-kit-talking-points"
            rows={5}
            value={talkingPoints}
            onChange={(e) => setTalkingPoints(e.target.value)}
            placeholder="Lead flavor notes, functional callouts, promo messaging, and sampling guidance..."
            className="w-full rounded-xl px-3 py-2.5 text-sm leading-relaxed"
            style={FIELD_STYLE}
          />
        </div>

        {/* Shopper FAQs */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Shopper FAQs ({shopperFaqs.length}/{MAX_SHOPPER_FAQS})
            </span>
            <button
              type="button"
              disabled={shopperFaqs.length >= MAX_SHOPPER_FAQS}
              onClick={() =>
                setShopperFaqs((prev) => [
                  ...prev,
                  { question: "", answer: "" },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg disabled:opacity-40 cursor-pointer"
              style={FIELD_STYLE}
            >
              <Plus size={12} strokeWidth={2} />
              Add FAQ
            </button>
          </div>
          {shopperFaqs.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              No shopper FAQs listed yet. Add common questions ambassadors hear at
              the table.
            </p>
          ) : (
            <div className="space-y-2.5">
              {shopperFaqs.map((faq, idx) => (
                <div
                  key={idx}
                  className="rounded-xl p-3 space-y-2"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`faq-q-${idx}`}
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Question #{idx + 1}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setShopperFaqs((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      aria-label={`Remove FAQ ${idx + 1}`}
                      className="text-xs inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <Trash2 size={12} strokeWidth={1.85} />
                      Remove
                    </button>
                  </div>
                  <input
                    id={`faq-q-${idx}`}
                    type="text"
                    value={faq.question}
                    onChange={(e) =>
                      setShopperFaqs((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, question: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="e.g. Is this sugar-free or caffeinated?"
                    className="w-full rounded-lg px-2.5 py-1.5 text-sm"
                    style={FIELD_STYLE}
                  />
                  <label
                    htmlFor={`faq-a-${idx}`}
                    className="block text-xs font-medium"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    Answer
                  </label>
                  <textarea
                    id={`faq-a-${idx}`}
                    rows={2}
                    value={faq.answer}
                    onChange={(e) =>
                      setShopperFaqs((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, answer: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Concise, shopper-ready answer..."
                    className="w-full rounded-lg px-2.5 py-1.5 text-sm"
                    style={FIELD_STYLE}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* BA Prep Links */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              BA Prep PDFs & Materials ({prepLinks.length}/{MAX_PREP_LINKS})
            </span>
            <button
              type="button"
              disabled={prepLinks.length >= MAX_PREP_LINKS}
              onClick={() =>
                setPrepLinks((prev) => [
                  ...prev,
                  { label: "", kind: "pdf", url: "", note: "" },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg disabled:opacity-40 cursor-pointer"
              style={FIELD_STYLE}
            >
              <Plus size={12} strokeWidth={2} />
              Add material
            </button>
          </div>
          {prepLinks.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              No prep PDFs or sell sheets attached yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {prepLinks.map((link, idx) => (
                <div
                  key={idx}
                  className="rounded-xl p-3 space-y-2"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Material #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPrepLinks((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove material ${idx + 1}`}
                      className="text-xs inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <Trash2 size={12} strokeWidth={1.85} />
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2 space-y-1">
                      <label
                        htmlFor={`prep-label-${idx}`}
                        className="block text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Title
                      </label>
                      <input
                        id={`prep-label-${idx}`}
                        type="text"
                        value={link.label}
                        onChange={(e) =>
                          setPrepLinks((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, label: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="e.g. Q4 Sell Sheet PDF"
                        className="w-full rounded-lg px-2.5 py-1.5 text-sm"
                        style={FIELD_STYLE}
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`prep-kind-${idx}`}
                        className="block text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Type
                      </label>
                      <select
                        id={`prep-kind-${idx}`}
                        value={link.kind}
                        onChange={(e) =>
                          setPrepLinks((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, kind: e.target.value }
                                : item,
                            ),
                          )
                        }
                        className="w-full rounded-lg px-2.5 py-1.5 text-sm"
                        style={FIELD_STYLE}
                      >
                        <option value="pdf">PDF</option>
                        <option value="link">Link</option>
                        <option value="image">Image</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`prep-url-${idx}`}
                        className="block text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        URL or uploaded file
                      </label>
                      <label
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md cursor-pointer"
                        style={FIELD_STYLE}
                      >
                        <Upload size={11} />
                        {uploadingIdx === idx ? "Uploading…" : "Upload PDF / image"}
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          disabled={uploadingIdx !== null}
                          onChange={(e) => void handleUploadPrepFile(idx, e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <input
                      id={`prep-url-${idx}`}
                      type="text"
                      value={link.url}
                      onChange={(e) =>
                        setPrepLinks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, url: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="https://... or upload above"
                      className="w-full rounded-lg px-2.5 py-1.5 text-sm"
                      style={FIELD_STYLE}
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor={`prep-note-${idx}`}
                      className="block text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Note for ambassadors (optional)
                    </label>
                    <input
                      id={`prep-note-${idx}`}
                      type="text"
                      value={link.note ?? ""}
                      onChange={(e) =>
                        setPrepLinks((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, note: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder="e.g. Review before Friday shifts"
                      className="w-full rounded-lg px-2.5 py-1.5 text-sm"
                      style={FIELD_STYLE}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Summary Note */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="brand-kit-summary-note"
              className="block text-xs font-semibold uppercase tracking-wide"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              What changed and why?
            </label>
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {summaryNote.length}/{MAX_SUMMARY_NOTE_CHARS}
            </span>
          </div>
          <textarea
            id="brand-kit-summary-note"
            rows={2}
            value={summaryNote}
            onChange={(e) => setSummaryNote(e.target.value)}
            placeholder="e.g. Updated holiday promo MSRP to $3.99 and added Tropical Punch FAQ."
            className="w-full rounded-xl px-3 py-2 text-sm"
            style={FIELD_STYLE}
          />
        </div>

        {errorMsg ? (
          <p
            role="alert"
            className="text-xs font-medium rounded-lg px-3 py-2"
            style={{
              color: "var(--spark-flag-ink)",
              background: "rgba(239, 90, 42, 0.12)",
              border: "1px solid rgba(239, 90, 42, 0.34)",
            }}
          >
            {errorMsg}
          </p>
        ) : null}

        <div
          className="flex items-center justify-end gap-2 pt-3"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <SparkGhostButton
            onClick={() => onOpenChange(false)}
            disabled={inFlight}
          >
            Cancel
          </SparkGhostButton>
          <SparkPrimaryButton type="submit" disabled={inFlight}>
            {inFlight ? "Submitting…" : "Submit for Ignite review"}
          </SparkPrimaryButton>
        </div>
      </form>
    </SparkSheet>
  );
};

export default ProposeBrandKitSheet;
