/**
 * Spark v2 — Help & Support page.
 *
 * Primary support path is the ticket form, which opens a real ticket via
 * createSupportTicket (success/error surfaced through the alert store),
 * alongside the interactive Setup Guide and direct staffing contact.
 */

import { Suspense, useEffect, useMemo, useState } from "react";
import { CanEdit } from "@/shared/ViewOnly";
import { Link, useLocation } from "react-router";
import { useMutation } from "react-relay/hooks";
import { ArrowRight, ExternalLink, Mail, Send } from "lucide-react";

import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAppearance } from "@/theme/appearance";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { CreateSupportTicketMutation } from "@/api/mutations/CreateSupportTicketMutation";
import type { CreateSupportTicketMutation as CreateSupportTicketMutationType } from "@api/mutations/__generated__/CreateSupportTicketMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  AdminSupportQueuePanel,
  RecentTenantTicketsPanel,
} from "./SupportTicketQueuePanel";

type TicketCategory = "question" | "bug" | "billing" | "other";

const CATEGORY_TABS: readonly LeafTabOption<TicketCategory>[] = [
  { key: "question", label: "Question", title: "General question" },
  { key: "bug", label: "Bug", title: "Something's broken" },
  { key: "billing", label: "Billing", title: "Billing / payroll" },
  { key: "other", label: "Other", title: "Something else" },
];

type HelpViewTab = "submit" | "queue";

const HELP_VIEW_TABS: readonly LeafTabOption<HelpViewTab>[] = [
  { key: "submit", label: "Submit ticket" },
  { key: "queue", label: "Support Queue" },
];

function resolveOriginPath(location: ReturnType<typeof useLocation>): string {
  const state = location.state as
    | { from?: string | { pathname?: string } }
    | null
    | undefined;
  const from = state?.from;
  if (typeof from === "string" && from.trim()) return from.trim();
  if (from && typeof from === "object" && typeof from.pathname === "string" && from.pathname.trim()) {
    return from.pathname.trim();
  }
  return location.pathname || "/help";
}

function readViewportDimensions(): string {
  if (typeof window === "undefined") return "unknown";
  return `${window.innerWidth}×${window.innerHeight}`;
}

const ResourceLink: React.FC<{
  title: string;
  body: string;
  href: string;
}> = ({ title, body, href }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="spark-card hov p-5 flex items-start justify-between gap-3"
    style={{ textDecoration: "none", color: "inherit" }}
  >
    <div className="min-w-0">
      <p className="font-bold text-sm inline-flex items-center gap-1.5">
        <Mail size={14} strokeWidth={1.75} style={{ color: "var(--spark-text-meta)" }} />
        <span>{title}</span>
      </p>
      <p
        className="text-xs mt-1"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {body}
      </p>
    </div>
    <ExternalLink
      size={14}
      strokeWidth={1.75}
      className="shrink-0 mt-0.5"
      style={{ color: "var(--spark-text-meta)" }}
    />
  </a>
);

const captionStyle: React.CSSProperties = {
  color: "var(--spark-text-meta)",
};

const SupportTicketForm: React.FC<{ onCreated?: () => void }> = ({ onCreated }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const location = useLocation();
  const appearance = useAppearance();
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const tenantMeta = useAuthStore((s) => s.tenantMeta);

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<TicketCategory>("question");
  const [body, setBody] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);
  const [explicitlyDisabledDiagnostics, setExplicitlyDisabledDiagnostics] =
    useState(false);
  const [viewport, setViewport] = useState<string>(readViewportDimensions);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setViewport(readViewportDimensions());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const workspaceBrand = useMemo(() => {
    const named = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);
    if (named) return named;
    if (tenantSlug) return tenantSlug;
    if (tenantId) return `Workspace #${tenantId}`;
    return "All workspaces";
  }, [tenantId, tenantMeta?.requestUrlName, tenantSlug]);

  const originPath = useMemo(() => resolveOriginPath(location), [location]);

  const themeLabel = useMemo(() => {
    if (appearance) return appearance;
    if (typeof document !== "undefined") {
      return document.documentElement.dataset.theme || "light";
    }
    return "light";
  }, [appearance]);

  const diagnosticsSnapshot = useMemo(
    () =>
      `Workspace diagnostics: Brand: ${workspaceBrand} | Page: ${originPath} | Theme: ${themeLabel} | Viewport: ${viewport}`,
    [originPath, themeLabel, viewport, workspaceBrand],
  );

  const handleCategoryChange = (next: TicketCategory) => {
    setCategory(next);
    if (next === "bug" && !explicitlyDisabledDiagnostics) {
      setIncludeDiagnostics(true);
    }
  };

  const handleToggleDiagnostics = (next: boolean) => {
    setIncludeDiagnostics(next);
    setExplicitlyDisabledDiagnostics(!next);
  };

  const [commit, inFlight] = useMutation<CreateSupportTicketMutationType>(
    CreateSupportTicketMutation,
  );

  const canSubmit = !inFlight && subject.trim() !== "" && body.trim() !== "";

  const submit = () => {
    if (!canSubmit) return;

    const trimmedBody = body.trim();
    const submittedBody = includeDiagnostics
      ? `${trimmedBody}\n\n---\n${diagnosticsSnapshot}`
      : trimmedBody;

    commit({
      variables: {
        input: {
          subject: subject.trim(),
          body: submittedBody,
          category,
        },
      },
      onCompleted: (res) => {
        const payload = res.createSupportTicket;
        if (payload?.success) {
          showAlert(
            "Support request sent — we'll be in touch.",
            "success",
          );
          setSubject("");
          setCategory("question");
          setBody("");
          setIncludeDiagnostics(false);
          setExplicitlyDisabledDiagnostics(false);
          onCreated?.();
        } else {
          showAlert(
            payload?.message ?? "Couldn't send your request.",
            "error",
          );
        }
      },
      onError: (err) => showAlert(`Couldn't send your request: ${err.message}`, "error"),
    });
  };

  return (
    <div className="spark-card p-5 space-y-4">
      <p
        className="text-xs font-semibold"
        style={{ color: "var(--spark-text-secondary)" }}
      >
        Open a support request
      </p>
      <label className="block">
        <span className="text-xs font-medium" style={captionStyle}>
          Subject
        </span>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          maxLength={200}
          placeholder="Short summary of what you need"
          className="spark-input mt-1 w-full px-3 py-2 rounded-xl text-sm"
        />
      </label>
      <div className="space-y-1.5">
        <span className="block text-xs font-medium" style={captionStyle}>
          Category
        </span>
        <LeafTabs
          size="sm"
          ariaLabel="Support ticket category"
          options={CATEGORY_TABS}
          value={category}
          onChange={handleCategoryChange}
        />
      </div>
      <label className="block">
        <span className="text-xs font-medium" style={captionStyle}>
          Details
        </span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={6}
          placeholder="What's going on? Include the request URL and any steps if it's a bug."
          className="spark-input mt-1 w-full px-3 py-2 rounded-xl text-sm resize-y"
        />
      </label>

      <div
        className="rounded-xl p-3 space-y-2"
        style={{
          background: "var(--spark-surface-2)",
          border: "1px solid var(--spark-border)",
        }}
      >
        <div
          data-testid="help-include-diagnostics-switch"
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <InkSwitch
            checked={includeDiagnostics}
            onChange={handleToggleDiagnostics}
            label="Include workspace & page diagnostics"
            className="text-xs font-medium"
          />
          <span className="text-xs" style={captionStyle}>
            {category === "bug"
              ? "Auto-enabled for bugs"
              : "Helps us reproduce issues faster"}
          </span>
        </div>

        {includeDiagnostics ? (
          <div
            data-testid="help-diagnostics-preview"
            className="rounded-lg px-3 py-2 mono text-xs flex flex-wrap items-center gap-x-3 gap-y-1 tab-num"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-hairline, var(--spark-border))",
              color: "var(--spark-text-secondary)",
            }}
          >
            <span>
              <strong style={{ color: "var(--spark-text)" }}>Brand:</strong> {workspaceBrand}
            </span>
            <span aria-hidden="true" style={captionStyle}>|</span>
            <span>
              <strong style={{ color: "var(--spark-text)" }}>Page:</strong> {originPath}
            </span>
            <span aria-hidden="true" style={captionStyle}>|</span>
            <span>
              <strong style={{ color: "var(--spark-text)" }}>Theme:</strong> {themeLabel}
            </span>
            <span aria-hidden="true" style={captionStyle}>|</span>
            <span>
              <strong style={{ color: "var(--spark-text)" }}>Viewport:</strong> {viewport}
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2">
        {(subject.trim() || body.trim()) ? (
          <button
            type="button"
            disabled={inFlight}
            onClick={() => {
              setSubject("");
              setBody("");
            }}
            className="spark-btn-ghost !text-xs"
          >
            Clear
          </button>
        ) : null}
        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          className="spark-btn-primary !text-sm"
        >
          <Send size={14} strokeWidth={1.75} />
          <span>{inFlight ? "Sending…" : "Send request"}</span>
        </button>
      </div>
    </div>
  );
};

export default function SparkHelp() {
  const { isAdmin } = useSparkRole();
  const { tenantId } = useAuthStore();
  const [helpTab, setHelpTab] = useState<HelpViewTab>("submit");
  const [ticketRefreshKey, setTicketRefreshKey] = useState(0);

  return (
    <Layout>
      <div className="space-y-6 max-w-4xl">
        <SparkPageHeader
          eyebrow="Help & support"
          title="How can we help?"
          support={
            <>
              Send the Ignite team a support request<CanEdit>, open the Setup Guide,</CanEdit> or reach us directly.
            </>
          }
        />

        {isAdmin ? (
          <LeafTabs
            size="sm"
            ariaLabel="Help views"
            options={HELP_VIEW_TABS}
            value={helpTab}
            onChange={setHelpTab}
          />
        ) : null}

        {isAdmin && helpTab === "queue" ? (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={<PanelSkeleton label="Loading support queue" />}
            >
              <AdminSupportQueuePanel />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <>
            {/* Built-in Interactive Setup Guide callout */}
            <div className="spark-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <p className="label-mini">Interactive playbook</p>
                <h2 className="display text-lg font-semibold">
                  Spark Setup &amp; Feature Guide
                </h2>
                <p className="text-xs sm:text-sm" style={{ color: "var(--spark-text-meta)" }}>
                  Step-by-step instructions and copyable snippets for Shelf &amp; Voice,
                  Buyer QBR Decks (.pptx), Saved Views &amp; Friday Digests, Outbound
                  Webhooks, and Spark MCP{isAdmin ? ", plus the admin Sandbox preview" : ""}.
                </p>
              </div>
              <Link
                to="/setup-guide"
                className="spark-btn-primary !text-xs shrink-0"
              >
                <span>Open Setup Guide</span>
                <ArrowRight size={13} strokeWidth={1.75} />
              </Link>
            </div>

            {/* Primary support path: open a ticket */}
            <SupportTicketForm
              onCreated={() => setTicketRefreshKey((k) => k + 1)}
            />

            {/* Signed-in tenant's recent ticket history */}
            {tenantId ? (
              <ErrorBoundary fallback={null}>
                <Suspense
                  fallback={<PanelSkeleton label="Loading recent tickets" />}
                >
                  <RecentTenantTicketsPanel
                    tenantId={String(tenantId)}
                    refreshKey={ticketRefreshKey}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : null}
          </>
        )}

        {/* Secondary fallback: direct contact */}
        <div>
          <h2
            className="display text-2xl font-bold mb-1"
            style={{ letterSpacing: "-0.02em" }}
          >
            Need a human right now?
          </h2>
          <p
            className="text-sm mb-3"
            style={{ color: "var(--spark-text-meta)" }}
          >
            For active shifts and time-sensitive issues, skip the ticket
            and reach us directly.
          </p>
          <div className="max-w-md">
            <ResourceLink
              title="Email staffing"
              body="staffing@igniteproductions.co — invites, scheduling, recaps"
              href="mailto:staffing@igniteproductions.co"
            />
          </div>
        </div>

        {/* Status */}
        <div
          className="spark-card p-5"
          style={{ borderColor: "rgba(95,184,239,0.25)" }}
        >
          <p
            className="text-xs font-semibold mb-2 inline-flex items-center gap-1.5"
            style={{ color: "var(--spark-sky)" }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--spark-sky)" }}
              aria-hidden="true"
            />
            <span>System status</span>
          </p>
          <p className="text-sm">
            Live on production · Cloud Run (us-central1) ·{" "}
            <Link
              to="/"
              className="underline"
              style={{ color: "var(--spark-sky)" }}
            >
              open workspace home
            </Link>
          </p>
          <p
            className="text-xs mt-2"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Hit a bug? Email{" "}
            <a
              href="mailto:events@igniteproductions.co"
              style={{ color: "var(--spark-text)" }}
            >
              events@igniteproductions.co
            </a>{" "}
            with the request URL and a screenshot — that's the
            fastest path to a fix.
          </p>
        </div>
      </div>
    </Layout>
  );
}
