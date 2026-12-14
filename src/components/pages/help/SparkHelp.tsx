/**
 * Spark v2 — Help & Support page.
 *
 * Primary support path is the ticket form, which opens a real ticket via
 * createSupportTicket (success/error surfaced through the alert store),
 * alongside the interactive Setup Guide and direct staffing contact.
 */

import { Suspense, useState } from "react";
import { Link } from "react-router";
import { useMutation } from "react-relay/hooks";

import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { CreateSupportTicketMutation } from "@/api/mutations/CreateSupportTicketMutation";
import type { CreateSupportTicketMutation as CreateSupportTicketMutationType } from "@api/mutations/__generated__/CreateSupportTicketMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  AdminSupportQueuePanel,
  RecentTenantTicketsPanel,
} from "./SupportTicketQueuePanel";

const CATEGORIES: { value: string; label: string }[] = [
  { value: "question", label: "General question" },
  { value: "bug", label: "Something's broken (bug)" },
  { value: "billing", label: "Billing / payroll" },
  { value: "other", label: "Something else" },
];

const ResourceLink: React.FC<{
  title: string;
  body: string;
  href: string;
}> = ({ title, body, href }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="spark-card hov p-5 block"
    style={{ textDecoration: "none", color: "inherit" }}
  >
    <p className="font-bold text-sm">{title}</p>
    <p
      className="text-xs mt-1"
      style={{ color: "var(--spark-text-meta)" }}
    >
      {body}
    </p>
  </a>
);

const inputStyle: React.CSSProperties = {
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

const captionStyle: React.CSSProperties = {
  color: "var(--spark-text-meta)",
};

const SupportTicketForm: React.FC<{ onCreated?: () => void }> = ({ onCreated }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0].value);
  const [body, setBody] = useState("");

  const [commit, inFlight] = useMutation<CreateSupportTicketMutationType>(
    CreateSupportTicketMutation,
  );

  const canSubmit = !inFlight && subject.trim() !== "" && body.trim() !== "";

  const submit = () => {
    if (!canSubmit) return;

    commit({
      variables: {
        input: {
          subject: subject.trim(),
          body: body.trim(),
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
          setCategory(CATEGORIES[0].value);
          setBody("");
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
    <div className="spark-card p-5 space-y-3">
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
          className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
          style={inputStyle}
        />
      </label>
      <label className="block">
        <span className="text-xs font-medium" style={captionStyle}>
          Category
        </span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
          style={inputStyle}
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-xs font-medium" style={captionStyle}>
          Details
        </span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={6}
          placeholder="What's going on? Include the request URL and any steps if it's a bug."
          className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
          style={inputStyle}
        />
      </label>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          className="px-4 py-2 rounded-xl text-sm font-semibold"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
            border: "none",
            opacity: canSubmit ? 1 : 0.5,
            cursor: canSubmit ? "pointer" : "not-allowed",
          }}
        >
          {inFlight ? "Sending…" : "Send request"}
        </button>
      </div>
    </div>
  );
};

export default function SparkHelp() {
  const { isAdmin } = useSparkRole();
  const { tenantId } = useAuthStore();
  const [helpTab, setHelpTab] = useState<"submit" | "queue">("submit");
  const [ticketRefreshKey, setTicketRefreshKey] = useState(0);

  return (
    <Layout>
      <div className="space-y-6 max-w-4xl">
        <SparkPageHeader
          eyebrow="Help & support"
          title="How can we help?"
          support="Send the Ignite team a support request, open the Setup Guide, or reach us directly."
        />

        {isAdmin ? (
          <div
            role="tablist"
            aria-label="Help views"
            className="inline-flex items-center gap-1 p-1 rounded-2xl"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {(
              [
                { id: "submit" as const, label: "Submit ticket" },
                { id: "queue" as const, label: "Support Queue" },
              ]
            ).map((t) => {
              const active = helpTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setHelpTab(t.id)}
                  className="px-4 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
                  style={{
                    background: active ? "var(--spark-selected-bg)" : "transparent",
                    color: active
                      ? "var(--spark-selected-ink)"
                      : "rgba(var(--spark-ink-rgb),0.68)",
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {isAdmin && helpTab === "queue" ? (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <div
                  className="spark-card p-6 text-sm"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Loading support queue…
                </div>
              }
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
                Open Setup Guide →
              </Link>
            </div>

            {/* Primary support path: open a ticket */}
            <SupportTicketForm
              onCreated={() => setTicketRefreshKey((k) => k + 1)}
            />

            {/* Signed-in tenant's recent ticket history */}
            {tenantId ? (
              <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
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
              open workspace home ↗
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
