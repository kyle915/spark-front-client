/**
 * Admin "Announcements" composer + feed. Clients read these in the web
 * notification bell. Ambassador announcements only went to the retired phone
 * app, so that audience is hidden (see AMBASSADOR_APP_TOOLS_ENABLED).
 * Lives at /announcements. Modeled on SparkAcademyManage.
 */
import React, { Suspense, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { X } from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { COMMUNICATION_HUB_TABS } from "@/shared/sparkHubNav";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkOverlay from "@/shared/SparkOverlay";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { AnnouncementsAdminQuery } from "@/api/queries/AnnouncementsAdminQuery";
import type { AnnouncementsAdminQuery as AnnouncementsAdminQueryType } from "@api/queries/__generated__/AnnouncementsAdminQuery.graphql";
import { CreateAnnouncementMutation } from "@/api/mutations/CreateAnnouncementMutation";
import type { CreateAnnouncementMutation as CreateAnnouncementMutationType } from "@api/mutations/__generated__/CreateAnnouncementMutation.graphql";
import { DeleteAnnouncementMutation } from "@/api/mutations/DeleteAnnouncementMutation";
import type { DeleteAnnouncementMutation as DeleteAnnouncementMutationType } from "@api/mutations/__generated__/DeleteAnnouncementMutation.graphql";
import { AMBASSADOR_APP_TOOLS_ENABLED } from "@/shared/ambassadorAppTools";

type AudienceOption = "all_bas" | "all_clients" | "all";
type AudienceFilter = "all" | "ambassadors" | "clients";

const DEFAULT_AUDIENCE: AudienceOption = AMBASSADOR_APP_TOOLS_ENABLED
  ? "all_bas"
  : "all_clients";

const AUDIENCE_LABELS: Record<AudienceOption, string> = {
  all_bas: "All Brand Ambassadors",
  all_clients: "All Brand Clients",
  all: "Everyone (BAs + Brand Clients)",
};

const AUDIENCE_FILTER_OPTIONS: readonly LeafTabOption<AudienceFilter>[] = [
  { key: "all", label: "All" },
  { key: "ambassadors", label: "Ambassadors" },
  { key: "clients", label: "Clients" },
];

type Row = {
  uuid: string;
  title: string;
  body: string;
  audience: string;
  publishedAt: string | null;
  createdByName: string;
};

function matchesAnnouncementAudienceFilter(
  audience: string,
  filter: AudienceFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "ambassadors") {
    return audience === "all_bas" || audience === "all";
  }
  return audience === "all_clients" || audience === "all";
}

function fmtWhen(iso: string | null): string {
  if (!iso) return "Draft";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

const Inner: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const { showAlert } = useAlertStore();
  // Bumped after create/delete so the list re-queries the network and
  // the new/removed row shows immediately — no manual page refresh.
  const [refreshKey, setRefreshKey] = useState(0);
  const data = useLazyLoadQuery<AnnouncementsAdminQueryType>(
    AnnouncementsAdminQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-and-network", fetchKey: refreshKey },
  );
  const rows = useMemo<Row[]>(
    () =>
      (data.announcementsAdmin ?? [])
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((a) => ({
          uuid: String(a.uuid),
          title: a.title,
          body: a.body,
          audience: a.audience || "all_bas",
          publishedAt: a.publishedAt ?? null,
          createdByName: a.createdByName,
        })),
    [data],
  );

  const [createCommit, creating] =
    useMutation<CreateAnnouncementMutationType>(CreateAnnouncementMutation);
  const [deleteCommit, deleting] =
    useMutation<DeleteAnnouncementMutationType>(DeleteAnnouncementMutation);

  const [audienceFilter, setAudienceFilter] = useState<AudienceFilter>(
    AMBASSADOR_APP_TOOLS_ENABLED ? "all" : "clients",
  );
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<AudienceOption>(DEFAULT_AUDIENCE);
  const [confirmSend, setConfirmSend] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);

  const hasUnsavedDraft = Boolean(title.trim() || body.trim());

  const filteredRows = useMemo(
    () =>
      rows.filter((r) =>
        matchesAnnouncementAudienceFilter(r.audience, audienceFilter),
      ),
    [rows, audienceFilter],
  );

  const ambassadorAlertCount = useMemo(
    () =>
      rows.filter((r) =>
        matchesAnnouncementAudienceFilter(r.audience, "ambassadors"),
      ).length,
    [rows],
  );

  const clientUpdateCount = useMemo(
    () =>
      rows.filter((r) =>
        matchesAnnouncementAudienceFilter(r.audience, "clients"),
      ).length,
    [rows],
  );

  const reset = useCallback(() => {
    setTitle("");
    setBody("");
    setAudience(DEFAULT_AUDIENCE);
    setComposing(false);
  }, []);

  const handleComposerKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "Tab" || !modalBodyRef.current) return;
      const focusable = Array.from(
        modalBodyRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (!active || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [],
  );

  const executeSend = useCallback(() => {
    setConfirmSend(false);
    createCommit({
      variables: {
        input: { title, body, audience, tenantId },
      },
      onCompleted: (resp) => {
        if (resp.createAnnouncement.success) {
          showAlert(
            `Announcement sent to ${AUDIENCE_LABELS[audience]}.`,
            "success",
          );
          reset();
          setRefreshKey((k) => k + 1);
        } else {
          showAlert(
            resp.createAnnouncement.message || "Send failed.",
            "error",
          );
        }
      },
      onError: () => showAlert("Send failed.", "error"),
    });
  }, [title, body, audience, tenantId, createCommit, showAlert, reset]);

  const send = useCallback(() => {
    if (!title.trim()) {
      showAlert("Title is required.", "warning");
      return;
    }
    setConfirmSend(true);
  }, [title, showAlert]);

  const onDelete = useCallback((r: Row) => {
    setPendingDelete(r);
  }, []);

  const executeDelete = useCallback(() => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    deleteCommit({
      variables: { input: { uuid: target.uuid } },
      onCompleted: (resp) => {
        if (!resp.deleteAnnouncement.success) {
          showAlert(
            resp.deleteAnnouncement.message || "Delete failed.",
            "error",
          );
        } else {
          showAlert("Announcement deleted.", "success");
          setRefreshKey((k) => k + 1);
        }
      },
      onError: () => showAlert("Delete failed.", "error"),
    });
  }, [pendingDelete, deleteCommit, showAlert]);

  const busy = creating || deleting;

  return (
    <div className="space-y-6 max-w-4xl">
      <SparkHubTabs
        tabs={COMMUNICATION_HUB_TABS}
        ariaLabel="Inbox sections"
      />
      <SparkPageHeader
        eyebrow="Communication"
        title="Announcements"
        support={
          AMBASSADOR_APP_TOOLS_ENABLED
            ? "Broadcast updates to Brand Ambassadors (mobile push), Brand Clients (in-app notifications), or everyone in this workspace."
            : "Post an update to every client login in this workspace. It shows in their notification bell."
        }
        action={
          <SparkPrimaryButton onClick={() => setComposing(true)} disabled={busy}>
            {hasUnsavedDraft && !composing ? "Resume draft" : "New announcement"}
          </SparkPrimaryButton>
        }
      />

      {AMBASSADOR_APP_TOOLS_ENABLED ? (
        <>
          <div className="spark-kpi-band">
            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-px"
              style={{ background: "var(--spark-hairline, var(--spark-border))" }}
            >
              <div
                className="px-4 py-3.5"
                style={{ background: "var(--spark-surface)" }}
              >
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Total broadcasts
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{ letterSpacing: "-0.025em", color: "var(--spark-text)" }}
                >
                  {rows.length.toLocaleString("en-US")}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Sent in this workspace
                </p>
              </div>
              <div
                className="px-4 py-3.5"
                style={{ background: "var(--spark-surface)" }}
              >
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Ambassador alerts
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{ letterSpacing: "-0.025em", color: "var(--spark-text)" }}
                >
                  {ambassadorAlertCount.toLocaleString("en-US")}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Mobile push notifications
                </p>
              </div>
              <div
                className="px-4 py-3.5"
                style={{ background: "var(--spark-surface)" }}
              >
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Client updates
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{ letterSpacing: "-0.025em", color: "var(--spark-text)" }}
                >
                  {clientUpdateCount.toLocaleString("en-US")}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Portal notification bell
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              data-testid="announcements-audience-filter"
              className="pill-group !p-0 !border-0 !bg-transparent"
            >
              <LeafTabs<AudienceFilter>
                size="sm"
                ariaLabel="Filter announcements by audience"
                value={audienceFilter}
                onChange={setAudienceFilter}
                options={AUDIENCE_FILTER_OPTIONS}
              />
            </div>
            {rows.length > 0 ? (
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {filteredRows.length} of {rows.length} shown
              </span>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="space-y-2">
        {rows.length === 0 ||
        (!AMBASSADOR_APP_TOOLS_ENABLED && filteredRows.length === 0) ? (
          <SparkEmptyState
            title="No announcements yet"
            body={
              AMBASSADOR_APP_TOOLS_ENABLED
                ? "Post your first to reach every BA."
                : "Post your first to reach every client login."
            }
          />
        ) : filteredRows.length === 0 ? (
          <SparkEmptyState
            title="No matching announcements"
            body="No announcements matched the selected audience filter."
            action={
              <button
                type="button"
                onClick={() => setAudienceFilter("all")}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
              >
                Show all announcements
              </button>
            }
          />
        ) : (
          filteredRows.map((r) => (
            <div
              key={r.uuid}
              className="spark-card p-4 flex items-start justify-between gap-3"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm">{r.title}</p>
                  <span className="chip chip-sm chip-muted">
                    {AUDIENCE_LABELS[r.audience as AudienceOption] ?? r.audience}
                  </span>
                </div>
                {r.body ? (
                  <p
                    className="text-sm mt-1"
                    style={{
                      color: "var(--spark-text-secondary)",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {r.body}
                  </p>
                ) : null}
                <p
                  className="mono text-xs mt-2"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  {fmtWhen(r.publishedAt).toUpperCase()} · {r.createdByName}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onDelete(r)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-orange)",
                  border:
                    "1px solid color-mix(in srgb, var(--spark-orange) 40%, transparent)",
                }}
              >
                DELETE
              </button>
            </div>
          ))
        )}
      </div>

      <SparkOverlay
        open={composing}
        onClose={() => setComposing(false)}
        closeOnScrim={!hasUnsavedDraft}
        saving={busy}
        size="lg"
        labelledBy="spark-new-announcement-heading"
      >
        <div
          ref={modalBodyRef}
          onKeyDown={handleComposerKeyDown}
          className="max-h-[82vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2
              id="spark-new-announcement-heading"
              className="display text-2xl font-bold m-0"
              style={{ letterSpacing: "-0.02em" }}
            >
              New announcement
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => setComposing(false)}
              aria-label="Close announcement composer"
              className="spark-btn-ghost !p-1.5 cursor-pointer disabled:opacity-50"
            >
              <X size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-3">
            <label className="block">
              <span
                className="mono text-xs"
                style={{
                  letterSpacing: "0.16em",
                  color: "var(--spark-text-meta)",
                }}
              >
                TITLE
              </span>
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </label>
            <label className="block">
              <span
                className="mono text-xs"
                style={{
                  letterSpacing: "0.16em",
                  color: "var(--spark-text-meta)",
                }}
              >
                MESSAGE
              </span>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={8}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </label>
            <label className="block">
              <span
                className="mono text-xs"
                style={{
                  letterSpacing: "0.16em",
                  color: "var(--spark-text-meta)",
                }}
              >
                AUDIENCE
              </span>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AudienceOption)}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                {AMBASSADOR_APP_TOOLS_ENABLED ? (
                  <option value="all_bas">All Brand Ambassadors (mobile push)</option>
                ) : null}
                <option value="all_clients">All Brand Clients (in-app bell)</option>
                {AMBASSADOR_APP_TOOLS_ENABLED ? (
                  <option value="all">Everyone (BAs + Brand Clients)</option>
                ) : null}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-6">
            {hasUnsavedDraft ? (
              <span
                className="text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Unsaved draft protected from outside clicks
              </span>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={reset}
                disabled={busy}
                className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {hasUnsavedDraft ? "DISCARD" : "CANCEL"}
              </button>
              <button
                type="button"
                onClick={send}
                disabled={busy}
                className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                  border: "none",
                }}
              >
                {busy
                  ? "SENDING…"
                  : audience === "all_clients"
                    ? "SEND TO CLIENTS"
                    : audience === "all"
                      ? "SEND TO EVERYONE"
                      : "SEND TO ALL BAs"}
              </button>
            </div>
          </div>
        </div>
      </SparkOverlay>
      {confirmSend ? (
        <SparkConfirm
          kicker="Broadcast"
          title={`Send announcement to ${AUDIENCE_LABELS[audience]}?`}
          body={
            audience === "all_clients"
              ? "Every Brand Client in this workspace will see this update in their in-app notification bell."
              : audience === "all"
                ? "Brand Ambassadors will receive a mobile push and Brand Clients will see this update in their portal bell."
                : "Every active Brand Ambassador in this workspace will receive a push notification."
          }
          confirmLabel={`Send to ${AUDIENCE_LABELS[audience]}`}
          busy={creating}
          onConfirm={executeSend}
          onCancel={() => setConfirmSend(false)}
        />
      ) : null}
      {pendingDelete ? (
        <SparkConfirm
          tone="danger"
          kicker="Announcements"
          title={`Delete "${pendingDelete.title}"?`}
          body={
            AMBASSADOR_APP_TOOLS_ENABLED
              ? "It will be removed from the Brand Ambassador feed right away."
              : "Clients will no longer see it."
          }
          confirmLabel="Delete announcement"
          busy={deleting}
          onConfirm={executeDelete}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}
    </div>
  );
};

export default function SparkAnnouncements() {
  const navigate = useNavigate();
  const { isAdmin } = useSparkRole();
  const { tenantId } = useAuthStore();

  if (!isAdmin) {
    return (
      <Layout>
        <div className="max-w-2xl space-y-3">
          <h1 className="display text-3xl font-bold">Admin only.</h1>
          <p style={{ color: "var(--spark-text-meta)" }}>
            Announcements is a Spark Admin feature.{" "}
            <button onClick={() => navigate("/")} className="underline">
              Back to Dashboard
            </button>
          </p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading announcements" />}>
        {tenantId ? (
          <Inner tenantId={tenantId} />
        ) : (
          <div className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            No tenant selected.
          </div>
        )}
      </Suspense>
    </Layout>
  );
}
