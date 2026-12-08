/**
 * Admin "Announcements" composer + feed — broadcasts to all Brand
 * Ambassadors in the current tenant and pushes them a notification.
 * Lives at /announcements. Modeled on SparkAcademyManage.
 */
import React, { Suspense, useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkConfirm from "@/shared/SparkConfirm";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { AnnouncementsAdminQuery } from "@/api/queries/AnnouncementsAdminQuery";
import type { AnnouncementsAdminQuery as AnnouncementsAdminQueryType } from "@api/queries/__generated__/AnnouncementsAdminQuery.graphql";
import { CreateAnnouncementMutation } from "@/api/mutations/CreateAnnouncementMutation";
import type { CreateAnnouncementMutation as CreateAnnouncementMutationType } from "@api/mutations/__generated__/CreateAnnouncementMutation.graphql";
import { DeleteAnnouncementMutation } from "@/api/mutations/DeleteAnnouncementMutation";
import type { DeleteAnnouncementMutation as DeleteAnnouncementMutationType } from "@api/mutations/__generated__/DeleteAnnouncementMutation.graphql";

type AudienceOption = "all_bas" | "all_clients" | "all";

const AUDIENCE_LABELS: Record<AudienceOption, string> = {
  all_bas: "All Brand Ambassadors",
  all_clients: "All Brand Clients",
  all: "Everyone (BAs + Brand Clients)",
};

type Row = {
  uuid: string;
  title: string;
  body: string;
  audience: string;
  publishedAt: string | null;
  createdByName: string;
};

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

  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<AudienceOption>("all_bas");
  const [confirmSend, setConfirmSend] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);

  const reset = useCallback(() => {
    setTitle("");
    setBody("");
    setAudience("all_bas");
    setComposing(false);
  }, []);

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
      <SparkPageHeader
        eyebrow="Communication"
        title="Announcements"
        support="Broadcast updates to Brand Ambassadors (mobile push), Brand Clients (in-app notifications), or everyone in this workspace."
        action={
          <SparkPrimaryButton onClick={() => setComposing(true)} disabled={busy}>
            New announcement
          </SparkPrimaryButton>
        }
      />

      <div className="space-y-2">
        {rows.length === 0 ? (
          <SparkEmptyState
            title="No announcements yet"
            body="Post your first to reach every BA."
          />
        ) : (
          rows.map((r) => (
            <div key={r.uuid} className="spark-card p-4 flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm">{r.title}</p>
                  <span className="chip chip-sm chip-muted">
                    {AUDIENCE_LABELS[(r.audience as AudienceOption)] ?? r.audience}
                  </span>
                </div>
                {r.body ? (
                  <p
                    className="text-sm mt-1"
                    style={{ color: "var(--spark-text-secondary)", whiteSpace: "pre-wrap" }}
                  >
                    {r.body}
                  </p>
                ) : null}
                <p
                  className="mono text-[10px] mt-2"
                  style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
                >
                  {fmtWhen(r.publishedAt).toUpperCase()} · {r.createdByName}
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => onDelete(r)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0"
                style={{
                  background: "transparent",
                  color: "rgba(255,90,42,0.95)",
                  border: "1px solid rgba(255,90,42,0.4)",
                }}
              >
                DELETE
              </button>
            </div>
          ))
        )}
      </div>

      {composing && (
        <div
          onClick={reset}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "grid", placeItems: "center", zIndex: 50 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="spark-card"
            style={{ width: "min(620px, 92vw)", padding: "1.5rem", maxHeight: "90vh", overflowY: "auto" }}
          >
            <h2 className="display text-2xl font-bold mb-4" style={{ letterSpacing: "-0.02em" }}>
              New announcement
            </h2>
            <div className="space-y-3">
              <label className="block">
                <span className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}>
                  TITLE
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
                  style={{ background: "var(--spark-bg)", border: "1px solid var(--spark-border)", color: "var(--spark-text)" }}
                />
              </label>
              <label className="block">
                <span className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}>
                  MESSAGE
                </span>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={8}
                  className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
                  style={{ background: "var(--spark-bg)", border: "1px solid var(--spark-border)", color: "var(--spark-text)" }}
                />
              </label>
              <label className="block">
                <span className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}>
                  AUDIENCE
                </span>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as AudienceOption)}
                  className="mt-1 w-full px-3 py-2 rounded-xl text-sm"
                  style={{ background: "var(--spark-bg)", border: "1px solid var(--spark-border)", color: "var(--spark-text)" }}
                >
                  <option value="all_bas">All Brand Ambassadors (mobile push)</option>
                  <option value="all_clients">All Brand Clients (in-app bell)</option>
                  <option value="all">Everyone (BAs + Brand Clients)</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={reset}
                disabled={busy}
                className="px-4 py-2 rounded-xl text-sm font-semibold"
                style={{ background: "transparent", color: "var(--spark-text)", border: "1px solid var(--spark-border)" }}
              >
                CANCEL
              </button>
              <button
                onClick={send}
                disabled={busy}
                className="px-4 py-2 rounded-xl text-sm font-semibold"
                style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)", border: "none" }}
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
      )}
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
          body="It will be removed from the Brand Ambassador feed right away."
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
      <Suspense
        fallback={
          <div className="grid place-items-center text-xs py-12" style={{ color: "var(--spark-text-meta)" }}>
            Loading announcements…
          </div>
        }
      >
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
