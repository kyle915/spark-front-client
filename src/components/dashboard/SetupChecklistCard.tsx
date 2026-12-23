import { useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { SetupChecklistQuery } from "@/api/queries/SetupChecklistQuery";
import type { SetupChecklistQuery as QueryType } from "@api/queries/__generated__/SetupChecklistQuery.graphql";
import { useFoldNumber, useInPhoneFold } from "@/shared/foldOnPhone";
import { useAuthStore } from "@/store/authStore";
import IssueCheckinLinkButton from "./IssueCheckinLinkButton";
import {
  buildSetupSteps,
  setupDismissKey,
  setupProgress,
  showSetupChecklist,
} from "./setupSteps";

type SetupChecklistResponseShape = {
  readonly setupProducts?: { readonly edges: ReadonlyArray<unknown> } | null;
  readonly setupTemplates?: { readonly edges: ReadonlyArray<unknown> } | null;
  readonly setupClients?: { readonly edges: ReadonlyArray<unknown> } | null;
  readonly setupRequests?: { readonly edges: ReadonlyArray<unknown> } | null;
  readonly setupRecaps?: { readonly edges: ReadonlyArray<unknown> } | null;
  readonly setupLegacyRecaps?: { readonly edges: ReadonlyArray<unknown> } | null;
  readonly setupTenant?: {
    readonly id: string;
    readonly uuid: unknown;
    readonly name: string;
    readonly checkinCode?: string | null;
  } | null;
};

const readDismissed = (tenantId: string): boolean => {
  try {
    return localStorage.getItem(setupDismissKey(tenantId)) === "1";
  } catch {
    return false;
  }
};

const Body: React.FC<{ tenantId: string; attempt: number; onDismiss: () => void }> = ({
  tenantId,
  attempt,
  onDismiss,
}) => {
  // Bumped after a check-in link is issued so the step ticks off.
  const [refetchKey, setRefetchKey] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const rawData = useLazyLoadQuery<QueryType>(
    SetupChecklistQuery,
    { tenantId },
    {
      fetchPolicy: attempt > 0 ? "network-only" : "store-and-network",
      fetchKey: `${refetchKey}:${attempt}`,
    },
  );
  const data = rawData as unknown as SetupChecklistResponseShape;
  const any = (c: { readonly edges: ReadonlyArray<unknown> } | null | undefined) =>
    (c?.edges?.length ?? 0) > 0;
  const tenant = data.setupTenant ?? null;
  const facts = {
    hasProducts: any(data.setupProducts),
    hasRecapTemplate: any(data.setupTemplates),
    hasClientContact: any(data.setupClients),
    hasCheckinLink: Boolean((tenant?.checkinCode ?? "").trim()),
    hasEvent: any(data.setupRequests),
    hasRecap: any(data.setupRecaps) || any(data.setupLegacyRecaps),
  };
  const steps = buildSetupSteps(facts);
  const progress = setupProgress(steps);
  const inFold = useInPhoneFold();
  useFoldNumber(`${progress.done} of ${progress.total} done`);
  if (!showSetupChecklist(facts)) return null;
  const name = tenant?.name;
  const nextStep = steps.find((s) => !s.done) ?? null;
  const isActiveBrand = facts.hasEvent || facts.hasRecap;

  if (isActiveBrand && !expanded && !inFold) {
    return (
      <section
        aria-label="Workspace setup"
        data-testid="setup-checklist-compact-bar"
        className="mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-full px-3.5 py-1.5 text-xs"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: "var(--spark-ok-ink)" }}
            aria-hidden="true"
          />
          <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
            Workspace setup
          </span>
          <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
            ·
          </span>
          <span className="tab-num font-medium" style={{ color: "var(--spark-text-secondary)" }}>
            {progress.done} of {progress.total} done
          </span>
          {nextStep ? (
            <>
              <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
                ·
              </span>
              {nextStep.to ? (
                <Link
                  to={nextStep.to}
                  className="font-medium truncate no-underline hover:underline underline-offset-4 transition"
                  style={{ color: "var(--spark-text)" }}
                >
                  Next: {nextStep.label} →
                </Link>
              ) : (
                <span className="font-medium truncate" style={{ color: "var(--spark-text)" }}>
                  Next: {nextStep.label} →
                </span>
              )}
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            data-testid="setup-checklist-expand-btn"
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium cursor-pointer transition spark-row-hover"
            style={{
              color: "var(--spark-text-secondary)",
              background: "transparent",
              border: "none",
            }}
          >
            <span>Expand</span>
            <ChevronDown size={12.5} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-medium underline underline-offset-4 shrink-0 cursor-pointer bg-transparent border-0 p-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Hide
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="spark-card p-5 mb-5" aria-label="Workspace setup">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="font-semibold" style={{ letterSpacing: "-0.01em" }}>
            {name
              ? `Finish setting up ${name}`
              : "Finish setting up this client"}
          </h3>
          <p className="text-sm tab-num" style={{ color: "var(--spark-text-meta)" }}>
            {progress.done} of {progress.total} done
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {isActiveBrand && !inFold ? (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-expanded={true}
              data-testid="setup-checklist-collapse-btn"
              className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer bg-transparent border-0 p-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <span>Collapse</span>
              <ChevronUp size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onDismiss}
            className="text-sm underline shrink-0 cursor-pointer bg-transparent border-0 p-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Hide
          </button>
        </div>
      </div>
      <div
        className="h-1 rounded-full mb-4 overflow-hidden"
        style={{ background: "var(--spark-border)" }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${(progress.done / progress.total) * 100}%`,
            background: "var(--spark-text)",
          }}
        />
      </div>
      <ol className="space-y-3">
        {steps.map((s) => (
          <li key={s.key} className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 w-5 h-5 rounded-full shrink-0 flex items-center justify-center"
              style={{
                border: "1px solid var(--spark-border)",
                background: s.done ? "var(--spark-text)" : "transparent",
                color: "var(--spark-bg)",
              }}
            >
              {s.done ? <Check size={12} strokeWidth={3} /> : null}
            </span>
            <div className="min-w-0 flex-1">
              <p
                className="text-sm font-semibold"
                style={
                  s.done
                    ? {
                        color: "var(--spark-text-meta)",
                        textDecoration: "line-through",
                      }
                    : undefined
                }
              >
                {s.label}
                <span className="sr-only">
                  {s.done ? " — done" : " — to do"}
                </span>
              </p>
              {!s.done ? (
                <p
                  className="text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {s.hint}
                </p>
              ) : null}
            </div>
            {!s.done && s.to ? (
              <Link to={s.to} className="text-sm underline shrink-0">
                {s.action}
              </Link>
            ) : null}
            {!s.done && s.key === "hasCheckinLink" ? (
              <IssueCheckinLinkButton tenantId={tenantId} onIssued={() => setRefetchKey((k) => k + 1)} />
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
};

/**
 * Staff-only dashboard card listing what a new workspace still needs.
 * Disappears on its own once every step is done; "Hide" tucks it away for
 * this browser.
 */
const SetupChecklistCard: React.FC<{ attempt?: number }> = ({ attempt = 0 }) => {
  const { tenantId } = useAuthStore();
  const id = tenantId ? String(tenantId) : "";
  const [dismissed, setDismissed] = useState(() =>
    id ? readDismissed(id) : true,
  );
  if (!id || dismissed) return null;
  return (
    <Body
      key={id}
      tenantId={id}
      attempt={attempt}
      onDismiss={() => {
        try {
          localStorage.setItem(setupDismissKey(id), "1");
        } catch {
          /* private mode — hide for this visit only */
        }
        setDismissed(true);
      }}
    />
  );
};

export default SetupChecklistCard;
