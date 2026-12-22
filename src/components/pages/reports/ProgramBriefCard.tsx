import { useEffect, useRef, useState } from "react";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { FileText, MessageSquare } from "lucide-react";
import { ProgramBriefQuery } from "@/api/queries/ProgramBriefQuery";
import type { ProgramBriefQuery as ProgramBriefQueryType } from "@api/queries/__generated__/ProgramBriefQuery.graphql";
import { TenantProgramAiBriefQuery } from "@/api/queries/TenantProgramAiBriefQuery";
import type { TenantProgramAiBriefQuery as TenantProgramAiBriefQueryType } from "@api/queries/__generated__/TenantProgramAiBriefQuery.graphql";
import {
  GenerateProgramBriefMutation,
  SaveProgramBriefMutation,
  SetProgramBriefReviewedMutation,
} from "@/api/mutations/ProgramBriefMutations";
import type { ProgramBriefMutationsGenerateMutation } from "@api/mutations/__generated__/ProgramBriefMutationsGenerateMutation.graphql";
import type { ProgramBriefMutationsSaveMutation } from "@api/mutations/__generated__/ProgramBriefMutationsSaveMutation.graphql";
import type { ProgramBriefMutationsReviewedMutation } from "@api/mutations/__generated__/ProgramBriefMutationsReviewedMutation.graphql";
import { briefFooter, bulletsToText, textToBullets } from "@/lib/programBrief";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import SparkConfirm from "@/shared/SparkConfirm";

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

type RangePreset = "30" | "90" | "180" | "ytd" | "custom";
type Brief = NonNullable<
  NonNullable<ProgramBriefQueryType["response"]["programBrief"]>["brief"]
>;
type AiBrief = TenantProgramAiBriefQueryType["response"]["tenantProgramAiBrief"];

export type ProgramBriefRequest = { kind: "readout" | "write"; id: number };

const TITLE = "Program brief";

/**
 * The short "what worked" note at the top of the program report.
 *
 * When a reviewed manual staff brief exists, it renders directly from the stored
 * row. When no manual brief exists the card stays hidden until someone asks for
 * the executive readout (`TenantProgramAiBriefQuery`) or, for Ignite staff, a
 * written brief from the report's More menu.
 */
const ProgramBriefCard: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: readonly string[];
  chains?: readonly string[];
  preset: RangePreset;
  staff: boolean;
  /** False while a custom range is missing a date and the page is showing a fallback. */
  canWrite?: boolean;
  /** Set from the report's More menu. With no saved brief the card stays hidden until then. */
  request?: ProgramBriefRequest | null;
}> = ({
  tenantId,
  startDate,
  endDate,
  states,
  chains,
  preset,
  staff,
  canWrite = true,
  request = null,
}) => {
  const relayEnv = useRelayEnvironment();
  const data = useLazyLoadQuery<ProgramBriefQueryType>(
    ProgramBriefQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );
  const view = data.programBrief;
  const [local, setLocal] = useState<Brief | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [paragraph, setParagraph] = useState("");
  const [bullets, setBullets] = useState("");
  const [quote, setQuote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmRewrite, setConfirmRewrite] = useState(false);

  const [aiBrief, setAiBrief] = useState<AiBrief | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiRequestIdRef = useRef(0);

  const statesKey = (states ?? []).join(",");
  const chainsKey = (chains ?? []).join(",");
  const windowKey = `${tenantId}|${startDate}|${endDate}|${preset}|${statesKey}|${chainsKey}`;
  useEffect(() => {
    aiRequestIdRef.current += 1;
    setLocal(undefined);
    setEditing(false);
    setProblem(null);
    setAiBrief(null);
    setAiLoading(false);
    setAiError(null);
  }, [windowKey]);

  const [generate, writing] = useMutation<ProgramBriefMutationsGenerateMutation>(
    GenerateProgramBriefMutation,
  );
  const [save, saving] = useMutation<ProgramBriefMutationsSaveMutation>(SaveProgramBriefMutation);
  const [review, reviewing] = useMutation<ProgramBriefMutationsReviewedMutation>(
    SetProgramBriefReviewedMutation,
  );
  const busy = writing || saving || reviewing;

  const handledRequestRef = useRef(0);
  const runRequestRef = useRef<(kind: ProgramBriefRequest["kind"]) => void>(() => {});
  useEffect(() => {
    if (!request || handledRequestRef.current === request.id) return;
    handledRequestRef.current = request.id;
    runRequestRef.current(request.kind);
  }, [request]);

  if (!view) return null;
  const brief = local === undefined ? view.brief : local;
  const showBrief =
    !!brief && (staff || (brief.status === "reviewed" && !brief.isDraft && !brief.stale));

  const take = (
    result:
      | {
          ok: boolean;
          reason?: string | null;
          brief?: Brief | null;
        }
      | null
      | undefined,
    fallback: string,
  ) => {
    if (!result?.ok || !result.brief) {
      setProblem(result?.reason || fallback);
      return;
    }
    setProblem(null);
    setLocal(result.brief);
    setEditing(false);
  };

  const runWrite = () => {
    setConfirmRewrite(false);
    setProblem(null);
    generate({
      variables: { tenantId, startDate, endDate, preset },
      onCompleted: (res) => take(res.generateProgramBrief, "The brief could not be written."),
      onError: () => setProblem("The brief could not be written."),
    });
  };

  const write = () => {
    if (busy || !canWrite) return;
    if (brief) {
      setConfirmRewrite(true);
      return;
    }
    runWrite();
  };

  const saveEdits = () => {
    if (busy || !brief) return;
    save({
      variables: {
        id: brief.id,
        paragraph: paragraph.trim(),
        bullets: textToBullets(bullets),
        quote: quote.trim(),
      },
      onCompleted: (res) => take(res.saveProgramBrief, "The edit could not be saved."),
      onError: () => setProblem("The edit could not be saved."),
    });
  };

  const setReviewed = (next: boolean) => {
    if (busy || !brief) return;
    review({
      variables: { id: brief.id, reviewed: next },
      onCompleted: (res) =>
        take(res.setProgramBriefReviewed, "The review could not be saved."),
      onError: () => setProblem("The review could not be saved."),
    });
  };

  const runAiReadout = async () => {
    if (aiLoading || !tenantId) return;
    const requestId = ++aiRequestIdRef.current;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetchQuery<TenantProgramAiBriefQueryType>(
        relayEnv,
        TenantProgramAiBriefQuery,
        {
          tenantId,
          startDate,
          endDate,
          states: states && states.length > 0 ? [...states] : null,
          chains: chains && chains.length > 0 ? [...chains] : null,
        },
        { fetchPolicy: "store-or-network" },
      ).toPromise();
      if (aiRequestIdRef.current !== requestId) return;
      const readout = res?.tenantProgramAiBrief;
      if (!readout || !readout.ok) {
        setAiError(
          readout?.reason?.trim() ||
            "Unable to generate executive readout for these dates.",
        );
        return;
      }
      setAiBrief(readout);
    } catch {
      if (aiRequestIdRef.current !== requestId) return;
      setAiError("Unable to generate executive readout right now.");
    } finally {
      if (aiRequestIdRef.current === requestId) {
        setAiLoading(false);
      }
    }
  };

  runRequestRef.current = (kind) => {
    if (showBrief || view.enough === false) return;
    if (kind === "write") write();
    else void runAiReadout();
  };

  if (!showBrief) {
    if (!request) return null;
    if (view.enough === false) {
      return (
        <section className="spark-card spark-data-card rounded-xl" aria-label={TITLE}>
          <h2 className="display text-lg font-bold" style={{ letterSpacing: "-0.02em" }}>
            {TITLE}
          </h2>
          <p className="text-sm mt-2" style={META}>
            Not enough approved recaps in these dates to write a brief.
          </p>
        </section>
      );
    }

    const readoutBullets = (aiBrief?.bullets ?? []).filter((b) => b.trim()).slice(0, 3);
    const scopeParts = [
      states && states.length > 0 ? `states: ${states.join(", ")}` : "",
      chains && chains.length > 0 ? `retailers: ${chains.join(", ")}` : "",
    ].filter(Boolean);
    const scopeSuffix = scopeParts.length > 0 ? ` (${scopeParts.join(" · ")})` : "";
    const aiShareText = aiBrief
      ? [
          aiBrief.headline,
          "",
          aiBrief.summary,
          ...(readoutBullets.length > 0
            ? ["", ...readoutBullets.map((line) => `• ${line}`)]
            : []),
          "",
          `— Spark Program Report (${startDate} to ${endDate}${scopeSuffix})`,
        ].join("\n")
      : "";
    const aiFollowUpQuestion = aiBrief?.headline
      ? `Follow up on the executive readout for ${startDate} to ${endDate}${scopeSuffix}: "${aiBrief.headline}". Which specific stores, SKUs, and field actions should we prioritize next?`
      : `Summarize key performance drivers and next field actions for ${startDate} to ${endDate}${scopeSuffix}.`;

    return (
      <section
        className="spark-card spark-data-card rounded-xl spark-print-keep"
        data-testid="program-ai-executive-brief-card"
        aria-label="Executive readout"
        id="program-brief"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className="mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-[8px] shrink-0"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-text-secondary)",
              }}
              aria-hidden="true"
            >
              <FileText size={14.5} strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <h2
                className="display text-base sm:text-lg font-bold m-0"
                style={{ letterSpacing: "-0.02em", color: "var(--spark-text)" }}
              >
                Executive readout
              </h2>
              <p className="text-xs mt-0.5 m-0 tab-num" style={META}>
                {aiBrief
                  ? `Grounded in approved recaps · ${startDate} → ${endDate}`
                  : `On-demand synthesis from approved recaps · ${startDate} → ${endDate}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              data-testid="program-generate-ai-brief-btn"
              onClick={() => void runAiReadout()}
              disabled={aiLoading || busy}
              className="px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2)",
                color: "var(--spark-text)",
              }}
            >
              <FileText size={13} strokeWidth={2} aria-hidden="true" />
              <span>
                {aiLoading
                  ? "Generating readout…"
                  : aiBrief
                    ? "Refresh readout"
                    : "Generate executive readout"}
              </span>
            </button>
            {staff && canWrite ? (
              <button
                type="button"
                className="spark-btn-ghost"
                onClick={write}
                disabled={busy || aiLoading}
              >
                {writing ? "Writing" : "Write brief"}
              </button>
            ) : null}
          </div>
        </div>

        {aiLoading ? (
          <div
            className="mt-4 space-y-2.5"
            aria-busy="true"
            aria-label="Generating executive readout"
          >
            <div className="spark-skeleton-bar h-4 w-2/3 rounded" />
            <div className="spark-skeleton-bar h-3.5 w-full max-w-2xl rounded" />
            <div className="spark-skeleton-bar h-3.5 w-5/6 max-w-xl rounded" />
          </div>
        ) : aiBrief ? (
          <>
            <div className="mt-4 max-w-3xl flex flex-col gap-2.5">
              {aiBrief.headline ? (
                <p
                  className="display text-base font-semibold leading-snug m-0"
                  style={{ color: "var(--spark-text)", letterSpacing: "-0.015em" }}
                >
                  {aiBrief.headline}
                </p>
              ) : null}
              {aiBrief.summary ? (
                <p className="text-sm leading-relaxed m-0" style={TEXT}>
                  {aiBrief.summary}
                </p>
              ) : null}
              {readoutBullets.length > 0 ? (
                <ul className="m-0 pl-5 list-disc flex flex-col gap-1.5">
                  {readoutBullets.map((line, index) => (
                    <li
                      key={`${index}-${line}`}
                      className="text-sm leading-relaxed"
                      style={TEXT}
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div
              className="mt-4 pt-3.5 flex items-center justify-between gap-2 flex-wrap print:hidden"
              style={{
                borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <CopyMorphButton
                  text={aiShareText}
                  label="Copy readout"
                  copiedLabel="Copied readout"
                  title="Copy executive readout for Slack or leadership email"
                  className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text)",
                  }}
                />
                <button
                  type="button"
                  onClick={() =>
                    dispatchOpenAskSpark({
                      tenantId,
                      question: aiFollowUpQuestion,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-85 active:scale-[0.98]"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                  }}
                  title="Open Ask Spark pre-seeded with this readout"
                >
                  <MessageSquare size={12.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Ask follow-up</span>
                </button>
              </div>
              <p className="text-xs m-0" style={META}>
                Grounded in approved recaps for this window
              </p>
            </div>
          </>
        ) : (
          <p className="text-sm mt-3 m-0 max-w-2xl leading-relaxed" style={META}>
            {staff && !canWrite
              ? "Pick both dates before writing a brief. Until then this page is showing the last 90 days."
              : "Generate a concise headline, 2–3 sentence summary, and three recommended actions grounded in approved recaps for this view."}
          </p>
        )}

        {aiError ? (
          <p className="text-sm mt-2.5 m-0" role="status" style={{ color: "var(--spark-orange)" }}>
            {aiError}
          </p>
        ) : null}
        {problem ? (
          <p className="text-sm mt-2.5 m-0" role="status" style={{ color: "var(--spark-orange)" }}>
            {problem}
          </p>
        ) : null}
      </section>
    );
  }

  if (!brief) return null;

  const savedBody = (className: string) => (
    <div className={className}>
      <p className="text-sm leading-relaxed m-0" style={TEXT}>
        {brief.paragraph}
      </p>
      {brief.bullets.length > 0 ? (
        <ul className="m-0 pl-5 list-disc flex flex-col gap-1">
          {brief.bullets.map((line, index) => (
            <li key={`${index}-${line}`} className="text-sm" style={TEXT}>
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {brief.quote ? (
        <blockquote className="m-0 text-sm" style={SECONDARY}>
          “{brief.quote}”
        </blockquote>
      ) : null}
    </div>
  );

  return (
    <section
      className="spark-card spark-data-card rounded-xl spark-print-keep"
      aria-label={TITLE}
      id="program-brief"
    >
      <h2 className="display text-lg font-bold" style={{ letterSpacing: "-0.02em" }}>
        {TITLE}
      </h2>
      {editing ? (
        <div className="mt-3 flex flex-col gap-2 max-w-3xl print:hidden">
          <textarea
            value={paragraph}
            onChange={(event) => setParagraph(event.target.value)}
            rows={4}
            aria-label="Brief paragraph"
            className="spark-input w-full rounded-xl px-3 py-2.5 text-sm leading-relaxed"
          />
          <textarea
            value={bullets}
            onChange={(event) => setBullets(event.target.value)}
            rows={3}
            aria-label="Brief bullets, one per line"
            placeholder="One bullet per line"
            className="spark-input w-full rounded-xl px-3 py-2.5 text-sm leading-relaxed"
          />
          <input
            value={quote}
            onChange={(event) => setQuote(event.target.value)}
            aria-label="Brief quote"
            placeholder="A comment from these recaps, copied in full, or leave blank"
            className="spark-input w-full rounded-xl px-3 py-2.5 text-sm"
          />
        </div>
      ) : null}
      {savedBody(
        editing
          ? "mt-3 max-w-3xl hidden print:block"
          : "mt-3 max-w-3xl flex flex-col gap-3",
      )}
      <p className="text-xs mt-3" style={META}>
        {briefFooter(brief)}
      </p>
      {staff ? (
        <div className="flex flex-wrap items-center gap-2 mt-3 print:hidden">
          {editing ? (
            <>
              <button type="button" className="spark-btn-ghost" onClick={saveEdits} disabled={busy}>
                {saving ? "Saving" : "Save edits"}
              </button>
              <button
                type="button"
                className="spark-btn-ghost"
                onClick={() => setEditing(false)}
                disabled={busy}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="spark-btn-ghost"
              onClick={() => {
                setParagraph(brief.paragraph);
                setBullets(bulletsToText(brief.bullets));
                setQuote(brief.quote ?? "");
                setEditing(true);
              }}
              disabled={busy}
            >
              Edit
            </button>
          )}
          {!brief.stale && !editing ? (
            <button
              type="button"
              className="spark-btn-ghost"
              onClick={() => setReviewed(brief.status !== "reviewed")}
              disabled={busy}
            >
              {brief.status === "reviewed" ? "Back to draft" : "Mark reviewed"}
            </button>
          ) : null}
          {canWrite ? (
            <button type="button" className="spark-btn-ghost" onClick={write} disabled={busy}>
              {writing ? "Writing" : "Write again"}
            </button>
          ) : null}
        </div>
      ) : null}
      {problem ? (
        <p className="text-sm mt-2" role="status" style={{ color: "var(--spark-orange)" }}>
          {problem}
        </p>
      ) : null}
      {confirmRewrite ? (
        <SparkConfirm
          tone="danger"
          kicker="Program brief"
          title="Write this brief again?"
          body="The current brief, including any manual edits, will be replaced."
          confirmLabel="Write again"
          busy={writing}
          onConfirm={runWrite}
          onCancel={() => setConfirmRewrite(false)}
        />
      ) : null}
    </section>
  );
};

export default ProgramBriefCard;
