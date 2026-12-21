import { Suspense, useCallback, useEffect, useState } from "react";
import { BookOpen, SquarePen, Trash2 } from "lucide-react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { COMMUNICATION_HUB_TABS } from "@/shared/sparkHubNav";
import useSparkRole from "@/hooks/useSparkRole";
import { ChatThreadsQuery } from "@/api/queries/ChatThreadsQuery";
import type { ChatThreadsQuery as ChatThreadsQueryType } from "@api/queries/__generated__/ChatThreadsQuery.graphql";
import { ArchiveChatThreadMutation } from "@/api/mutations/ArchiveChatThreadMutation";
import type { ArchiveChatThreadMutation as ArchiveChatThreadMutationType } from "@api/mutations/__generated__/ArchiveChatThreadMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import BroadcastComposer from "./BroadcastComposer";
import ChatConversation from "./ChatConversation";

/**
 * Admin-side chat page — split layout, thread list on the left,
 * conversation pane on the right. Mirrors the mobile inbox shape
 * but with the admin-side unread counts (unreadForAdmin).
 *
 * The conversation pane is the shared <ChatConversation> component,
 * reused as-is inside the BA profile modal's "DM" flow so a thread
 * looks + behaves identically wherever it's opened.
 *
 * Polling: thread list refreshes every 30s while the page is open;
 * the active conversation refreshes every 15s. Both stop when the
 * tab is hidden (Page Visibility API) — push notifications still
 * deliver while the admin is elsewhere on the site, and the
 * sidebar badge picks up the count on the next 60s tick.
 */

const THREAD_LIST_POLL_MS = 30 * 1000;

function fmtRelative(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return "just now";
  const s = Math.floor(ms / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function initials(name: string): string {
  return (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");
}

/* ─── Thread list pane ─── */

const ThreadList: React.FC<{
  refreshKey: number;
  selectedUuid: string | null;
  initialQuery?: string;
  onSelect: (uuid: string) => void;
  onDeleted: (uuid: string) => void;
}> = ({ refreshKey, selectedUuid, initialQuery = "", onSelect, onDeleted }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitArchive, isArchiving] =
    useMutation<ArchiveChatThreadMutationType>(ArchiveChatThreadMutation);
  const data = useLazyLoadQuery<ChatThreadsQueryType>(
    ChatThreadsQuery,
    {},
    { fetchPolicy: "store-and-network", fetchKey: refreshKey },
  );
  const threads = (data?.chatThreads ?? []).filter(Boolean);
  const [search, setSearch] = useState(initialQuery);
  const [unreadOnly, setUnreadOnly] = useState(false);

  useEffect(() => {
    if (!initialQuery.trim() || selectedUuid || threads.length === 0) return;
    const needle = initialQuery.trim().toLowerCase();
    const match = threads.find((t) =>
      String(t.ambassadorName ?? "").toLowerCase().includes(needle),
    );
    if (match?.uuid) onSelect(String(match.uuid));
  }, [initialQuery, onSelect, selectedUuid, threads]);

  const unreadCount = threads.filter((t) => (t.unreadForAdmin ?? 0) > 0).length;
  const filteredThreads = threads.filter((t) => {
    if (unreadOnly && (t.unreadForAdmin ?? 0) <= 0) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const hay = [t.ambassadorName, t.jobName, t.lastMessagePreview]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const [pendingDelete, setPendingDelete] = useState<{ uuid: string; name: string } | null>(null);

  const executeDelete = () => {
    if (!pendingDelete) return;
    const { uuid } = pendingDelete;
    setPendingDelete(null);
    commitArchive({
      variables: { input: { threadUuid: uuid, archived: true } },
      onCompleted: (res) => {
        if (res.archiveChatThread) {
          showAlert("Chat deleted.", "success");
          onDeleted(uuid);
        } else {
          showAlert("Couldn't delete chat.", "error");
        }
      },
      onError: (err) => showAlert(`Delete failed: ${err.message}`, "error"),
    });
  };
  if (threads.length === 0) {
    return (
      <div className="p-6 text-center" style={{ color: "var(--spark-text-meta)" }}>
        <p className="mono text-[11px] mb-2" style={{ letterSpacing: "0.18em" }}>
          CHAT · EMPTY
        </p>
        <p className="text-sm">No threads yet. BAs will appear here as they message in.</p>
      </div>
    );
  }
  return (
    <div>
      <div
        className="p-2.5 space-y-2"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search BA, job, or message…"
          aria-label="Search chat threads"
          className="w-full px-3 py-1.5 rounded-lg text-xs"
          style={{
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        />
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setUnreadOnly(false)}
            className="px-2.5 py-1 rounded-full font-semibold cursor-pointer"
            style={{
              background: !unreadOnly ? "var(--spark-surface-2)" : "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            All ({threads.length})
          </button>
          <button
            type="button"
            onClick={() => setUnreadOnly(true)}
            className="spark-press px-2.5 py-1 rounded-full font-semibold cursor-pointer"
            style={{
              background: unreadOnly ? "var(--spark-lime)" : "transparent",
              color: unreadOnly ? "var(--spark-on-accent)" : "var(--spark-text-secondary)",
              border: `1px solid ${unreadOnly ? "var(--spark-lime)" : "var(--spark-border)"}`,
            }}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>
      <div className="overflow-y-auto" style={{ maxHeight: "calc(100dvh - 255px)" }}>
      {filteredThreads.length === 0 ? (
        <div className="p-6 text-center text-xs" style={{ color: "var(--spark-text-meta)" }}>
          No matching threads.
        </div>
      ) : (
      filteredThreads.map((t) => {
        const active = t.uuid === selectedUuid;
        const name = String(t.ambassadorName ?? "this BA");
        return (
          <div
            key={t.uuid}
            className="group w-full px-4 py-3 flex items-center gap-3 transition"
            style={{
              background: active ? "var(--spark-surface-2)" : "transparent",
              borderBottom: "1px solid var(--spark-border)",
            }}
          >
            <button
              onClick={() => onSelect(String(t.uuid))}
              className="flex-1 min-w-0 text-left flex items-center gap-3"
              style={{ background: "transparent", border: "none" }}
            >
              <span
                className="spark-avatar"
                style={{
                  width: 36,
                  height: 36,
                  fontSize: "0.8rem",
                  background: t.kind === "job" ? "rgba(95,184,239,0.15)" : undefined,
                }}
              >
                {t.kind === "job"
                  ? initials(String(t.jobName ?? "Job"))
                  : initials(String(t.ambassadorName ?? "BA"))}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm truncate">
                    {t.ambassadorName ?? "Ambassador"}
                  </p>
                  <span
                    className="mono text-[11px]"
                    style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}
                  >
                    {fmtRelative(t.lastMessageAt)}
                  </span>
                </div>
                <p
                  className="text-xs truncate mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {t.kind === "job" && t.jobName ? (
                    <span style={{ color: "var(--spark-sky, #5fb8ef)" }}>
                      {t.jobName} ·{" "}
                    </span>
                  ) : null}
                  {t.lastMessageSenderIsAmbassador ? "" : "You: "}
                  {t.lastMessagePreview ?? "No messages yet"}
                </p>
              </div>
            </button>
            {t.unreadForAdmin > 0 ? (
              <span
                className="mono text-[11px] rounded-full px-2 py-0.5 shrink-0"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                  letterSpacing: "0.06em",
                  fontWeight: 700,
                }}
              >
                {t.unreadForAdmin > 99 ? "99+" : t.unreadForAdmin}
              </span>
            ) : null}
            {/* Trash / delete (soft delete) — touch-visible on mobile, appears on row hover on sm+. */}
            <button
              type="button"
              onClick={() => setPendingDelete({ uuid: String(t.uuid), name })}
              disabled={isArchiving}
              title="Delete chat"
              aria-label={`Delete chat with ${name}`}
              className="shrink-0 rounded-lg p-1.5 text-xs transition opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 cursor-pointer"
              style={{
                background: "transparent",
                color: "var(--spark-flag-ink)",
                border: "1px solid rgba(210,72,27,0.4)",
              }}
            >
              <Trash2 size={14} strokeWidth={1.75} />
            </button>
          </div>
        );
      }))}
      </div>
      {pendingDelete ? (
        <SparkConfirm
          tone="danger"
          kicker="Chat inbox"
          title={`Delete chat with ${pendingDelete.name}?`}
          body="It's removed from your inbox list, though messages remain recoverable."
          confirmLabel="Delete chat"
          busy={isArchiving}
          onConfirm={executeDelete}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}
    </div>
  );
};

/* ─── Page shell ─── */

const SparkChatPage: React.FC = () => {
  const { isAdmin } = useSparkRole();
  const [searchParams, setSearchParams] = useSearchParams();
  // Deep-link support: `/chat?thread=<uuid>` pre-selects that conversation
  // (used when the admin opens a DM from a job applicant). Seed the
  // selection once from the URL, then strip the param so it doesn't stick.
  const [selectedUuid, setSelectedUuid] = useState<string | null>(
    () => searchParams.get("thread"),
  );
  const [initialQuery] = useState(() => searchParams.get("q") ?? "");
  const [refreshKey, setRefreshKey] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => {
    if (searchParams.has("thread")) {
      const next = new URLSearchParams(searchParams);
      next.delete("thread");
      setSearchParams(next, { replace: true });
    }
    // Only on mount — we just want to clear the seed param once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll the thread list every 30s so new conversations + unread
  // counts stay current without manual refresh.
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (id) return;
      id = setInterval(() => setRefreshKey((k) => k + 1), THREAD_LIST_POLL_MS);
    };
    const stop = () => {
      if (id) {
        clearInterval(id);
        id = null;
      }
    };
    const onVis = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const onSent = useCallback(() => {
    // Bump the thread list so the new "last message" preview +
    // sender flag refresh after our send.
    setRefreshKey((k) => k + 1);
  }, []);

  return (
    <Layout>
      <div className="max-w-6xl">
        <div className="mb-4">
          <SparkHubTabs
            tabs={COMMUNICATION_HUB_TABS}
            ariaLabel="Inbox sections"
          />
        </div>
        <SparkPageHeader
          className="mb-4"
          eyebrow="Communications"
          title="Chat"
          support="Two-way messaging with your BAs. General DMs and per-job threads in one place; mobile push notifies them on every reply."
          action={
            <>
              {isAdmin ? (
                <Link
                  to="/help-knowledge"
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 no-underline transition bg-spark-surface text-spark-text border border-spark-border hover:bg-spark-surface-2"
                >
                  <BookOpen size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Help Knowledge</span>
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                <SquarePen size={15} strokeWidth={1.85} aria-hidden="true" />
                <span>New message</span>
              </button>
            </>
          }
        />
        <div
          className="grid grid-cols-1 md:grid-cols-[340px_1fr] rounded-2xl overflow-hidden bg-spark-surface border border-spark-border"
        >
          <div
            className={
              selectedUuid
                ? "hidden md:block md:border-r md:border-spark-border"
                : "block md:border-r md:border-spark-border"
            }
          >
            <Suspense
              fallback={
                <div
                  className="p-4 space-y-3"
                  role="status"
                  aria-busy="true"
                  aria-label="Loading chat threads"
                >
                  <div className="skeleton-block h-8 w-full rounded-lg" />
                  <div className="skeleton-block h-14 w-full rounded-xl" />
                  <div className="skeleton-block h-14 w-full rounded-xl" />
                  <div className="skeleton-block h-14 w-full rounded-xl" />
                </div>
              }
            >
              <ThreadList
                refreshKey={refreshKey}
                selectedUuid={selectedUuid}
                initialQuery={initialQuery}
                onSelect={setSelectedUuid}
                onDeleted={(uuid) => {
                  // Clear the conversation pane if the open thread was the
                  // one deleted, then refetch so the row drops out.
                  setSelectedUuid((cur) => (cur === uuid ? null : cur));
                  setRefreshKey((k) => k + 1);
                }}
              />
            </Suspense>
          </div>
          <div
            className={
              selectedUuid
                ? "flex flex-col min-w-0"
                : "hidden md:flex md:flex-col md:justify-center min-w-0"
            }
          >
            {selectedUuid ? (
              <>
                <div
                  data-testid="chat-mobile-back-bar"
                  className="md:hidden sticky top-0 z-10 flex items-center justify-between gap-2 px-3 py-2 bg-spark-surface border-b border-spark-border"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedUuid(null)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-spark-text hover:bg-spark-surface-2 cursor-pointer transition"
                  >
                    ← Threads
                  </button>
                </div>
                <Suspense
                  fallback={
                    <div
                      className="p-5 space-y-3"
                      role="status"
                      aria-busy="true"
                      aria-label="Loading conversation"
                    >
                      <div className="skeleton-block h-12 w-2/3 rounded-xl" />
                      <div className="skeleton-block h-12 w-1/2 rounded-xl ml-auto" />
                      <div className="skeleton-block h-16 w-3/4 rounded-xl" />
                    </div>
                  }
                >
                  <ChatConversation threadUuid={selectedUuid} onSent={onSent} />
                </Suspense>
              </>
            ) : (
              <div className="p-10 text-center" style={{ color: "var(--spark-text-meta)" }}>
                <p
                  className="mono text-[11px] mb-2"
                  style={{ letterSpacing: "0.18em" }}
                >
                  SELECT A THREAD
                </p>
                <p className="text-sm">
                  Pick a conversation on the left to read + reply.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
      {composerOpen ? (
        <BroadcastComposer
          onClose={() => setComposerOpen(false)}
          onSent={() => setRefreshKey((k) => k + 1)}
        />
      ) : null}
    </Layout>
  );
};

export default SparkChatPage;
