import React, { useEffect, useState } from "react";
import { useMutation } from "react-relay/hooks";
import { Info, Plus, Trash2 } from "lucide-react";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { useAlertStore } from "@/store/alertStore";
import { ProposeBrandKitUpdateMutation } from "@/api/mutations/BrandKitMutations";
import type { BrandKitMutationsProposeMutation as ProposeMutationType } from "@api/mutations/__generated__/BrandKitMutationsProposeMutation.graphql";
import type { BrandKitQuery as BrandKitQueryType } from "@api/queries/__generated__/BrandKitQuery.graphql";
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

  const [talkingPoints, setTalkingPoints] = useState("");
  const [targetMsrp, setTargetMsrp] = useState("");
  const [clearTargetMsrp, setClearTargetMsrp] = useState(false);
  const [shopperFaqs, setShopperFaqs] = useState<BrandKitFaqDraft[]>([]);
  const [prepLinks, setPrepLinks] = useState<BrandKitPrepLinkDraft[]>([]);
  const [summaryNote, setSummaryNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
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
  }, [open, brandKit]);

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
          className="rounded-xl p-3 flex items-start gap-2.5 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <Info size={15} strokeWidth={1.85} className="shrink-0 mt-0.5" />
          <span>
            Submitted updates stay in review and do not change what ambassadors
            see until approved by Ignite.
          </span>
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
                    <label
                      htmlFor={`prep-url-${idx}`}
                      className="block text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      URL
                    </label>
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
                      placeholder="https://..."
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
