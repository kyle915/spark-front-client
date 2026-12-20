import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { commitMutation, fetchQuery } from "react-relay";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Check, Copy, Search } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkConfirm from "@/shared/SparkConfirm";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import environment from "@/api/relay/environment";
import {
  ClientRecapDecksQuery,
  ClientRecapDraftPdfQuery,
  ClientRecapDraftQuery,
  ClientRecapDraftsQuery,
} from "@/api/queries/ClientRecapDraftQuery";
import type { ClientRecapDraftQuery as DraftQueryType } from "@api/queries/__generated__/ClientRecapDraftQuery.graphql";
import type { ClientRecapDraftQueryDecksQuery as DecksQueryType } from "@api/queries/__generated__/ClientRecapDraftQueryDecksQuery.graphql";
import type { ClientRecapDraftQueryListQuery as DraftsQueryType } from "@api/queries/__generated__/ClientRecapDraftQueryListQuery.graphql";
import type { ClientRecapDraftQueryPdfQuery as PdfQueryType } from "@api/queries/__generated__/ClientRecapDraftQueryPdfQuery.graphql";
import {
  CreateClientRecapDraftMutation,
  SetClientRecapDeckStatusMutation,
  UpdateClientRecapDraftMutation,
} from "@/api/mutations/ClientRecapDraftMutations";
import type { ClientRecapDraftMutationsCreateMutation as CreateType } from "@api/mutations/__generated__/ClientRecapDraftMutationsCreateMutation.graphql";
import type { ClientRecapDraftMutationsUpdateMutation as UpdateType } from "@api/mutations/__generated__/ClientRecapDraftMutationsUpdateMutation.graphql";
import type { ClientRecapDraftMutationsStatusMutation as StatusType } from "@api/mutations/__generated__/ClientRecapDraftMutationsStatusMutation.graphql";
import { TenantPhotoGalleryQuery } from "@/api/queries/TenantPhotoGalleryQuery";
import type { TenantPhotoGalleryQuery as GalleryQueryType } from "@api/queries/__generated__/TenantPhotoGalleryQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import {
  addPhoto,
  cleanNextSteps,
  cleanTakeaways,
  initialRange,
  isDirty,
  MAX_DRAFT_PHOTOS,
  MAX_NEXT_STEPS,
  MAX_TAKEAWAYS,
  moveItem,
  photoPlace,
  rangeProblem,
  shortDay,
  statusLabel,
  statusNote,
  textSourceNote,
  toggleIn,
  type DraftPhoto,
  type DraftText,
} from "./clientRecapDraft";
import { downloadPdf } from "./downloadPdf";

type Draft = NonNullable<DraftQueryType["response"]["clientRecapDraft"]["draft"]>;
type DraftSummary = DraftsQueryType["response"]["clientRecapDrafts"][number];
type ReadyDeckSummary = DecksQueryType["response"]["clientRecapDecks"][number];

type DatePresetKey = "7d" | "30d" | "last_month" | "qtd" | "custom";
type SavedDraftStatus = "draft" | "ready" | "sent";
type SavedDraftFilter = "all" | SavedDraftStatus;

const DATE_PRESET_TABS: readonly LeafTabOption<DatePresetKey>[] = [
  { key: "7d", label: "Last 7d" },
  { key: "30d", label: "Last 30d" },
  { key: "last_month", label: "Last month" },
  { key: "qtd", label: "QTD" },
  { key: "custom", label: "Custom" },
];

const SENT_DECKS_STORAGE_KEY = "spark.clientRecapDeckSentUuids";

const readSentDeckUuids = (): Set<string> => {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SENT_DECKS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
};

const writeSentDeckUuid = (uuid: string, sent: boolean): void => {
  if (typeof window === "undefined") return;
  try {
    const set = readSentDeckUuids();
    if (sent) set.add(uuid);
    else set.delete(uuid);
    window.localStorage.setItem(
      SENT_DECKS_STORAGE_KEY,
      JSON.stringify(Array.from(set)),
    );
  } catch {
    // Ignore storage errors (private mode / quota).
  }
};

const toYmd = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const rangeForPreset = (
  preset: Exclude<DatePresetKey, "custom">,
  today: Date = new Date(),
): { start: string; end: string } => {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (preset === "7d") {
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    return { start: toYmd(start), end: toYmd(end) };
  }
  if (preset === "30d") {
    const start = new Date(end);
    start.setDate(start.getDate() - 30);
    return { start: toYmd(start), end: toYmd(end) };
  }
  if (preset === "last_month") {
    const start = new Date(end.getFullYear(), end.getMonth() - 1, 1);
    const lastDay = new Date(end.getFullYear(), end.getMonth(), 0);
    return { start: toYmd(start), end: toYmd(lastDay) };
  }
  const quarterStartMonth = Math.floor(end.getMonth() / 3) * 3;
  const start = new Date(end.getFullYear(), quarterStartMonth, 1);
  return { start: toYmd(start), end: toYmd(end) };
};

const inferPreset = (
  start: string,
  end: string,
  today: Date = new Date(),
): DatePresetKey => {
  for (const key of ["7d", "30d", "last_month", "qtd"] as const) {
    const candidate = rangeForPreset(key, today);
    if (candidate.start === start && candidate.end === end) return key;
  }
  return "custom";
};

const savedStatusLabel = (status: SavedDraftStatus): string => {
  if (status === "sent") return "Sent";
  if (status === "ready") return "Ready";
  return "Draft";
};

const savedStatusChipClass = (status: SavedDraftStatus): string => {
  if (status === "sent") return "chip-sky";
  if (status === "ready") return "chip-lime";
  return "chip-muted";
};

const buildClientEmailSummary = ({
  title,
  tenantName,
  period,
  deckNumbers,
  summary,
  takeaways,
  nextSteps,
}: {
  title: string;
  tenantName: string;
  period: string;
  deckNumbers: ReadonlyArray<{ readonly label: string; readonly value: number }>;
  summary: string;
  takeaways: readonly string[];
  nextSteps: readonly string[];
}): string => {
  const lines: string[] = [];
  const cleanTitle = title.trim() || "Client Recap Deck";
  lines.push(
    tenantName && !cleanTitle.toLowerCase().includes(tenantName.toLowerCase())
      ? `${tenantName} — ${cleanTitle}`
      : cleanTitle,
  );
  if (period.trim()) {
    lines.push(`Period: ${period.trim()}`);
  }

  if (deckNumbers.length > 0) {
    lines.push("", "Headline Metrics:");
    for (const metric of deckNumbers) {
      lines.push(`• ${metric.label}: ${metric.value.toLocaleString("en-US")}`);
    }
  }

  const trimmedSummary = summary.trim();
  if (trimmedSummary) {
    lines.push("", "Summary:", trimmedSummary);
  }

  const cleanedTakeaways = cleanTakeaways(takeaways);
  if (cleanedTakeaways.length > 0) {
    lines.push("", "Key Takeaways:");
    for (const item of cleanedTakeaways) {
      lines.push(`• ${item}`);
    }
  }

  const cleanedNextSteps = cleanNextSteps(nextSteps);
  if (cleanedNextSteps.length > 0) {
    lines.push("", "Next Steps:");
    cleanedNextSteps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
  }

  return lines.join("\n");
};

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
};

const meta: React.CSSProperties = { color: "var(--spark-text-meta)" };
const secondary: React.CSSProperties = { color: "var(--spark-text-secondary)" };

const Label: React.FC<{ htmlFor?: string; children: React.ReactNode }> = ({ htmlFor, children }) => (
  <label htmlFor={htmlFor} className="block text-xs mb-1" style={meta}>
    {children}
  </label>
);

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
    {children}
  </h2>
);

const StaffOnly: React.FC = () => (
  <Layout>
    <div className="spark-empty spark-scale">
      <h1 className="spark-title text-2xl font-semibold">This page is for Ignite staff.</h1>
      <p className="spark-support mt-2 mx-auto">
        Your program report has the numbers, photos and feedback for any dates you pick.
      </p>
      <Link to="/reports" className="spark-btn-ghost mt-4">
        Open the program report
      </Link>
    </div>
  </Layout>
);

/* ─── Start: pick dates, see recent drafts ─────────────────────────── */

const StartDraft: React.FC = () => {
  const { tenantId } = useAuthStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const first = useMemo(
    () => initialRange(params.get("start"), params.get("end")),
    [params],
  );
  const [start, setStart] = useState(first.start);
  const [end, setEnd] = useState(first.end);
  const [preset, setPreset] = useState<DatePresetKey>(() =>
    inferPreset(first.start, first.end),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<readonly DraftSummary[]>([]);
  const [readyDecks, setReadyDecks] = useState<readonly ReadyDeckSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<SavedDraftFilter>("all");
  const [draftSearch, setDraftSearch] = useState("");

  useEffect(() => {
    if (!tenantId) return;
    let live = true;
    const tid = String(tenantId);
    Promise.all([
      fetchQuery<DraftsQueryType>(environment, ClientRecapDraftsQuery, { tenantId: tid })
        .toPromise()
        .catch(() => null),
      fetchQuery<DecksQueryType>(environment, ClientRecapDecksQuery, { tenantId: tid })
        .toPromise()
        .catch(() => null),
    ]).then(([draftsData, decksData]) => {
      if (!live) return;
      setRecent(draftsData?.clientRecapDrafts ?? []);
      setReadyDecks(decksData?.clientRecapDecks ?? []);
    });
    return () => {
      live = false;
    };
  }, [tenantId]);

  const handlePresetChange = (next: DatePresetKey) => {
    setPreset(next);
    if (next === "custom") return;
    const range = rangeForPreset(next);
    setStart(range.start);
    setEnd(range.end);
  };

  const handleStartChange = (nextStart: string) => {
    setStart(nextStart);
    setPreset(inferPreset(nextStart, end));
  };

  const handleEndChange = (nextEnd: string) => {
    setEnd(nextEnd);
    setPreset(inferPreset(start, nextEnd));
  };

  const problem = rangeProblem(start, end);

  const create = () => {
    if (busy || problem || !tenantId) return;
    setBusy(true);
    setError("");
    commitMutation<CreateType>(environment, {
      mutation: CreateClientRecapDraftMutation,
      variables: { tenantId: String(tenantId), startDate: start, endDate: end },
      onCompleted: (data) => {
        setBusy(false);
        const result = data.createClientRecapDraft;
        if (result.ok && result.draft) {
          navigate(`/reports/client-recap/${result.draft.uuid}`);
        } else {
          setError(result.reason || "The draft could not be made.");
        }
      },
      onError: () => {
        setBusy(false);
        setError("The draft could not be made. Try again.");
      },
    });
  };

  const recentWithStatus = useMemo(() => {
    const readyByUuid = new Map(readyDecks.map((d) => [d.uuid, d]));
    const sentUuids = readSentDeckUuids();
    return recent.map((d) => {
      const ready = readyByUuid.get(d.uuid);
      const status: SavedDraftStatus = ready
        ? sentUuids.has(d.uuid)
          ? "sent"
          : "ready"
        : "draft";
      return {
        ...d,
        status,
        readyAt: ready?.readyAt ?? "",
      };
    });
  }, [recent, readyDecks]);

  const statusCounts = useMemo(() => {
    const counts = { all: recentWithStatus.length, draft: 0, ready: 0, sent: 0 };
    for (const d of recentWithStatus) {
      counts[d.status] += 1;
    }
    return counts;
  }, [recentWithStatus]);

  const statusTabs = useMemo<readonly LeafTabOption<SavedDraftFilter>[]>(
    () => [
      { key: "all", label: "All", count: statusCounts.all },
      { key: "draft", label: "Draft", count: statusCounts.draft },
      { key: "ready", label: "Ready", count: statusCounts.ready },
      { key: "sent", label: "Sent", count: statusCounts.sent },
    ],
    [statusCounts],
  );

  const visibleDrafts = useMemo(() => {
    const q = draftSearch.trim().toLowerCase();
    return recentWithStatus.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        d.title || "Client recap deck",
        d.period,
        d.tenantName,
        d.status,
        savedStatusLabel(d.status),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [recentWithStatus, statusFilter, draftSearch]);

  const hasDraftFilter = statusFilter !== "all" || Boolean(draftSearch.trim());

  return (
    <Layout>
      <div className="space-y-5 max-w-3xl spark-scale">
        <SparkPageHeader
          title="Client recap deck"
          support="The end-of-program deck for the dates you pick: headline numbers, where it ran, what consumers said, the best photos and a short summary. You check and edit it, then mark it ready to share with the brand."
        />

        {!tenantId ? (
          <p className="text-sm" style={meta}>
            Choose a client first.
          </p>
        ) : (
          <>
            <div className="spark-card p-5 space-y-4">
              <div className="space-y-2">
                <span className="label-mini block" style={meta}>
                  Date window
                </span>
                <LeafTabs
                  size="sm"
                  ariaLabel="Quick date presets for client recap deck"
                  options={DATE_PRESET_TABS}
                  value={preset}
                  onChange={handlePresetChange}
                />
              </div>

              <div className="flex items-end gap-3 flex-wrap">
                <div>
                  <Label htmlFor="draft-start">From</Label>
                  <input
                    id="draft-start"
                    type="date"
                    value={start}
                    max={end || undefined}
                    onChange={(e) => handleStartChange(e.target.value)}
                    className="spark-input rounded-lg px-3 py-2 text-sm min-h-[38px]"
                    style={{ colorScheme: inputColorScheme() }}
                  />
                </div>
                <div>
                  <Label htmlFor="draft-end">To</Label>
                  <input
                    id="draft-end"
                    type="date"
                    value={end}
                    min={start || undefined}
                    onChange={(e) => handleEndChange(e.target.value)}
                    className="spark-input rounded-lg px-3 py-2 text-sm min-h-[38px]"
                    style={{ colorScheme: inputColorScheme() }}
                  />
                </div>
                <button
                  type="button"
                  className="spark-btn-primary"
                  onClick={create}
                  disabled={busy || Boolean(problem)}
                >
                  {busy ? "Building…" : "Build the deck"}
                </button>
              </div>
              {problem ? (
                <p className="text-sm" style={meta}>
                  {problem}
                </p>
              ) : null}
              {busy ? (
                <p className="text-sm" style={secondary} role="status">
                  Pulling the numbers, photos and consumer comments and writing a first draft. This
                  can take up to a minute. For a big program the summary is finished in the
                  background.
                </p>
              ) : null}
              {error ? (
                <p className="text-sm" role="alert" style={{ color: "var(--spark-flag-ink)" }}>
                  {error}
                </p>
              ) : null}
              <p className="text-xs" style={meta}>
                Built from approved recaps only, with no-product visits left out of the demo count.
                Only Ignite staff see it until you mark it ready; nothing is emailed.
              </p>
            </div>

            <div className="spark-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle>Recent decks</SectionTitle>
                <span className="text-xs tab-num" style={meta}>
                  {visibleDrafts.length} of {recentWithStatus.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <LeafTabs
                  size="sm"
                  ariaLabel="Filter saved recap decks by status"
                  options={statusTabs}
                  value={statusFilter}
                  onChange={setStatusFilter}
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="relative flex items-center">
                    <Search
                      size={13}
                      strokeWidth={1.75}
                      className="absolute left-2.5 pointer-events-none"
                      style={meta}
                    />
                    <input
                      type="search"
                      data-testid="client-recap-drafts-search-input"
                      value={draftSearch}
                      onChange={(e) => setDraftSearch(e.target.value)}
                      placeholder="Search title, window, or status…"
                      aria-label="Search recent recap decks"
                      className="spark-input rounded-lg pl-8 pr-3 py-1.5 text-xs w-56"
                    />
                  </label>
                  {hasDraftFilter ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter("all");
                        setDraftSearch("");
                      }}
                      className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                    >
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>

              {recentWithStatus.length === 0 ? (
                <p className="text-sm pt-2 m-0" style={meta}>
                  No saved decks yet — pick a date window above to build your first deck.
                </p>
              ) : visibleDrafts.length === 0 ? (
                <div className="py-5 text-center space-y-2">
                  <p className="text-sm m-0" style={secondary}>
                    No saved decks match the current search or status filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("all");
                      setDraftSearch("");
                    }}
                    className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <ul className="list-none p-0 m-0">
                  {visibleDrafts.map((d) => (
                    <li
                      key={d.uuid}
                      className="flex items-center justify-between gap-3 py-2.5 flex-wrap"
                      style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <Link
                          to={`/reports/client-recap/${d.uuid}`}
                          className="text-sm font-semibold hover:underline truncate"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {d.title || "Client recap deck"}
                        </Link>
                        <span
                          className={`chip chip-sm shrink-0 ${savedStatusChipClass(d.status)}`}
                        >
                          {savedStatusLabel(d.status)}
                        </span>
                      </div>
                      <span className="text-xs shrink-0" style={meta}>
                        {d.period}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
};

/* ─── Photo picker ─────────────────────────────────────────────────── */

const PhotoPicker: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  chosen: readonly DraftPhoto[];
  onAdd: (p: DraftPhoto) => void;
  onClose: () => void;
}> = ({ tenantId, startDate, endDate, chosen, onAdd, onClose }) => {
  const [bestOnly, setBestOnly] = useState(true);
  const [photos, setPhotos] = useState<DraftPhoto[] | null>(null);

  useEffect(() => {
    let live = true;
    setPhotos(null);
    fetchQuery<GalleryQueryType>(environment, TenantPhotoGalleryQuery, {
      tenantId,
      startDate,
      endDate,
      state: null,
      store: null,
      category: null,
      picksOnly: bestOnly,
      first: 60,
      offset: 0,
    })
      .toPromise()
      .then((data) => {
        if (!live) return;
        setPhotos(
          (data?.tenantPhotoGallery?.photos ?? []).map((p) => ({
            id: p.id,
            url: p.url,
            category: p.category,
            caption: p.caption,
            store: p.store,
            state: p.state,
            eventDate: p.eventDate,
            isPick: p.isPick,
          })),
        );
      })
      .catch(() => {
        if (live) setPhotos([]);
      });
    return () => {
      live = false;
    };
  }, [tenantId, startDate, endDate, bestOnly]);

  const taken = new Set(chosen.map((p) => p.id));
  const full = chosen.length >= MAX_DRAFT_PHOTOS;

  return (
    <div
      className="p-4 mt-4"
      style={{
        border: "1px solid var(--spark-hairline, var(--spark-border))",
        borderRadius: "var(--spark-radius-control, 8px)",
      }}
    >
      <div className="flex items-center gap-3 flex-wrap">
        <LeafTabs
          size="sm"
          ariaLabel="Which photos to choose from"
          value={bestOnly ? "best" : "all"}
          onChange={(next) => setBestOnly(next === "best")}
          options={[
            { key: "best", label: "Best photos" },
            { key: "all", label: "All photos" },
          ]}
        />
        <button
          type="button"
          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold ml-auto"
          onClick={onClose}
        >
          Done
        </button>
      </div>
      {photos === null ? (
        <div
          aria-busy="true"
          aria-label="Loading photos"
          className="grid gap-3 grid-cols-2 sm:grid-cols-4 mt-3"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="skeleton-block w-full aspect-[4/3] rounded-[8px]" />
              <div className="skeleton-block h-3 w-3/4 rounded" />
            </div>
          ))}
        </div>
      ) : photos.length === 0 ? (
        <p className="text-sm mt-3" style={meta}>
          {bestOnly
            ? "No best photos in these dates yet. Choose All photos to pick from everything."
            : "No approved photos in these dates."}
        </p>
      ) : (
        <ul className="grid gap-3 grid-cols-2 sm:grid-cols-4 list-none p-0 mt-3 mb-0">
          {photos.map((p) => {
            const added = taken.has(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={added || full}
                  onClick={() => onAdd(p)}
                  className="block w-full text-left disabled:opacity-50"
                  aria-label={`Add photo: ${p.caption || p.category || "field photo"}, ${photoPlace(p)}`}
                >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    alt=""
                    className="w-full aspect-[4/3] block"
                    style={{
                      borderRadius: "var(--spark-radius-control, 8px)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  />
                  <span className="block text-xs mt-1 truncate" style={secondary}>
                    {added ? "In the draft" : p.caption || p.category || "Field photo"}
                  </span>
                  <span className="block text-xs truncate" style={meta}>
                    {photoPlace(p)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {full ? (
        <p className="text-xs mt-3" style={meta}>
          The deck holds {MAX_DRAFT_PHOTOS} photos. Remove one to add another.
        </p>
      ) : null}
    </div>
  );
};

/* ─── Editor ───────────────────────────────────────────────────────── */

const BUILD_POLL_MS = 20_000;

const StatusPill: React.FC<{ status: string }> = ({ status }) => (
  <span
    className="inline-block text-xs font-semibold px-2.5 py-1 whitespace-nowrap"
    style={{
      borderRadius: 999,
      border: "1px solid var(--spark-border)",
      color: "var(--spark-text)",
      background:
        status === "ready" ? "rgba(var(--spark-ok-rgb), 0.18)" : "var(--spark-surface)",
    }}
  >
    {statusLabel(status)}
  </span>
);

const LineList: React.FC<{
  label: string;
  lines: string[];
  max: number;
  addLabel: string;
  onChange: (next: string[]) => void;
}> = ({ label, lines, max, addLabel, onChange }) => (
  <div>
    <ol className="list-none p-0 m-0 space-y-2">
      {lines.map((line, i) => (
        <li key={i} className="flex items-start gap-2">
          <span
            className="text-sm pt-2 w-5 shrink-0"
            style={{ ...meta, fontVariantNumeric: "tabular-nums" }}
          >
            {i + 1}.
          </span>
          <textarea
            aria-label={`${label} ${i + 1}`}
            value={line}
            rows={2}
            onChange={(e) => onChange(lines.map((t, j) => (j === i ? e.target.value : t)))}
            className="spark-input flex-1 rounded-lg px-3 py-2 text-sm leading-relaxed resize-y"
          />
          <button
            type="button"
            className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs mt-0.5 shrink-0"
            onClick={() => onChange(lines.filter((_, j) => j !== i))}
          >
            Remove
          </button>
        </li>
      ))}
    </ol>
    {lines.length < max ? (
      <button
        type="button"
        className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold mt-2.5"
        onClick={() => onChange([...lines, ""])}
      >
        {addLabel}
      </button>
    ) : null}
  </div>
);

const VisitRow: React.FC<{
  visit: Draft["leftOutVisits"][number];
  toggle?: { checked: boolean; onChange: (on: boolean) => void };
}> = ({ visit, toggle }) => {
  const where = [visit.store || "Store not recorded", visit.state].filter(Boolean).join(", ");
  return (
    <li
      className="py-2.5 flex items-start gap-3"
      style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
    >
      {toggle ? (
        <input
          type="checkbox"
          className="mt-1"
          checked={toggle.checked}
          onChange={(e) => toggle.onChange(e.target.checked)}
          aria-label={`Count the ${shortDay(visit.day)} visit to ${where} as a demo`}
        />
      ) : null}
      <div className="min-w-0">
        <p className="text-sm m-0" style={{ color: "var(--spark-text)" }}>
          {[shortDay(visit.day), where].filter(Boolean).join(" · ")}
          <span style={meta}> · {visit.label}</span>
        </p>
        {visit.evidence ? (
          <p className="text-xs m-0 mt-0.5" style={meta}>
            Notes: {visit.evidence}
          </p>
        ) : null}
      </div>
    </li>
  );
};

const DraftEditorSkeleton: React.FC = () => (
  <div
    data-testid="recap-draft-skeleton"
    aria-busy="true"
    aria-label="Loading client recap deck"
    className="space-y-5 max-w-5xl spark-scale"
  >
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-2">
        <div className="skeleton-block h-7 w-52 rounded-lg" />
        <div className="skeleton-block h-4 w-64 rounded" />
      </div>
      <div className="flex items-center gap-2">
        <div className="skeleton-block h-9 w-28 rounded-lg" />
        <div className="skeleton-block h-9 w-32 rounded-lg" />
      </div>
    </div>

    {/* Section 1: Status & cover */}
    <div className="spark-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="skeleton-block h-6 w-24 rounded-full" />
        <div className="skeleton-block h-8 w-44 rounded-lg" />
      </div>
      <div className="skeleton-block h-4 w-3/4 rounded" />
      <div className="skeleton-block h-10 w-full rounded-lg" />
    </div>

    {/* Section 2: Headline numbers */}
    <div className="spark-card p-5 space-y-4">
      <div className="skeleton-block h-4 w-36 rounded" />
      <div className="grid gap-x-6 gap-y-4 grid-cols-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="skeleton-block h-7 w-20 rounded" />
            <div className="skeleton-block h-3 w-24 rounded" />
          </div>
        ))}
      </div>
    </div>

    {/* Section 3: Summary & photos */}
    <div className="spark-card p-5 space-y-4">
      <div className="skeleton-block h-4 w-44 rounded" />
      <div className="skeleton-block h-24 w-full rounded-lg" />
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="skeleton-block w-full aspect-[4/3] rounded-lg" />
        ))}
      </div>
    </div>
  </div>
);

const Editor: React.FC<{ uuid: string }> = ({ uuid }) => {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [takeaways, setTakeaways] = useState<string[]>([]);
  const [nextSteps, setNextSteps] = useState<string[]>([]);
  const [hiddenQuotes, setHiddenQuotes] = useState<string[]>([]);
  const [keptVisits, setKeptVisits] = useState<string[]>([]);
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [saved, setSaved] = useState<DraftText | null>(null);
  const [saving, setSaving] = useState(false);
  const [sharingMode, setSharingMode] = useState<
    "silent" | "notify" | "draft" | null
  >(null);
  const sharing = sharingMode !== null;
  const [downloading, setDownloading] = useState(false);
  const [downloadingPptx, setDownloadingPptx] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [pendingLeaveTo, setPendingLeaveTo] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const apply = useCallback((d: Draft) => {
    const loadedPhotos = d.photos.map((p) => ({ ...p }));
    const hidden = d.quoteChoices.filter((q) => q.hidden).map((q) => q.text);
    const kept = d.leftOutVisits.filter((v) => v.kept).map((v) => v.key);
    setDraft(d);
    setTitle(d.title);
    setSummary(d.summary);
    setTakeaways([...d.takeaways]);
    setNextSteps([...d.nextSteps]);
    setHiddenQuotes(hidden);
    setKeptVisits(kept);
    setPhotos(loadedPhotos);
    setSaved({
      title: d.title,
      summary: d.summary,
      takeaways: [...d.takeaways],
      photoIds: loadedPhotos.map((p) => p.id),
      nextSteps: [...d.nextSteps],
      hiddenQuotes: hidden,
      keptVisits: kept,
    });
  }, []);

  const load = useCallback(
    () =>
      fetchQuery<DraftQueryType>(
        environment,
        ClientRecapDraftQuery,
        { uuid },
        { fetchPolicy: "network-only" },
      )
        .toPromise()
        .then((data) => {
          const result = data?.clientRecapDraft;
          if (!result?.ok || !result.draft) {
            setLoadError(result?.reason || "The draft could not be loaded.");
            return null;
          }
          apply(result.draft);
          return result.draft;
        })
        .catch(() => {
          setLoadError("The draft could not be loaded.");
          return null;
        }),
    [uuid, apply],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // A big program is finished in the background: check back until it is.
  const building = draft?.status === "building";
  useEffect(() => {
    if (!building) return;
    const poll = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void load();
    };
    const timer = window.setInterval(poll, BUILD_POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [building, load]);

  const current: DraftText = useMemo(
    () => ({
      title,
      summary,
      takeaways,
      photoIds: photos.map((p) => p.id),
      nextSteps,
      hiddenQuotes,
      keptVisits,
    }),
    [title, summary, takeaways, photos, nextSteps, hiddenQuotes, keptVisits],
  );
  const dirty = saved ? isDirty(saved, current) : false;
  const canEdit = Boolean(draft?.canEdit);
  const hasUnsavedChanges = canEdit && dirty;

  useEffect(() => {
    if (!hasUnsavedChanges || typeof window === "undefined") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!hasUnsavedChanges || typeof document === "undefined") return;
    const onDocumentClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) {
        return;
      }
      const rawHref = anchor.getAttribute("href") ?? "";
      if (!rawHref.startsWith("/") || rawHref.startsWith("//")) return;
      if (rawHref === `${window.location.pathname}${window.location.search}`) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setPendingLeaveTo(rawHref);
    };
    document.addEventListener("click", onDocumentClick, true);
    return () => document.removeEventListener("click", onDocumentClick, true);
  }, [hasUnsavedChanges]);

  const save = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        if (!title.trim()) {
          showAlert("Give the deck a title.", "error");
          resolve(false);
          return;
        }
        setSaving(true);
        commitMutation<UpdateType>(environment, {
          mutation: UpdateClientRecapDraftMutation,
          variables: {
            uuid,
            title: title.trim(),
            summary: summary.trim(),
            takeaways: cleanTakeaways(takeaways),
            photoIds: photos.map((p) => p.id),
            nextSteps: cleanNextSteps(nextSteps),
            hiddenQuotes,
            keptVisits,
          },
          onCompleted: (data) => {
            const result = data.updateClientRecapDraft;
            if (!result.ok || !result.draft) {
              setSaving(false);
              showAlert(result.reason || "Your changes could not be saved.", "error");
              resolve(false);
              return;
            }
            void load().then((d) => {
              setSaving(false);
              resolve(Boolean(d));
            });
          },
          onError: () => {
            setSaving(false);
            showAlert("Your changes could not be saved. Try again.", "error");
            resolve(false);
          },
        });
      }),
    [uuid, title, summary, takeaways, photos, nextSteps, hiddenQuotes, keptVisits, showAlert, load],
  );

  const setStatus = async (
    next: "ready" | "draft",
    notifyClient = false,
  ) => {
    if (sharing) return;
    const mode = next === "draft" ? "draft" : notifyClient ? "notify" : "silent";
    setSharingMode(mode);
    try {
      if (next === "ready" && dirty && !(await save())) return;
      await new Promise<void>((resolve) => {
        commitMutation<StatusType>(environment, {
          mutation: SetClientRecapDeckStatusMutation,
          variables: {
            uuid,
            status: next,
            notifyClient: next === "ready" ? notifyClient : false,
          },
          onCompleted: (data) => {
            const result = data.setClientRecapDeckStatus;
            if (!result.ok) {
              showAlert(result.reason || "That change could not be saved.", "error");
              resolve();
              return;
            }
            writeSentDeckUuid(uuid, next === "ready" && notifyClient);
            showAlert(
              next === "ready"
                ? notifyClient
                  ? "Shared and client notified by email and in-app alert."
                  : "Shared. The brand can download it from their program report. Nothing was emailed."
                : "Back to a staff draft. The brand can no longer see it.",
              "success",
            );
            void load().then(() => resolve());
          },
          onError: () => {
            showAlert("That change could not be saved. Try again.", "error");
            resolve();
          },
        });
      });
    } finally {
      setSharingMode(null);
    }
  };

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      if (dirty && canEdit && !(await save())) return;
      const data = await fetchQuery<PdfQueryType>(
        environment,
        ClientRecapDraftPdfQuery,
        { uuid },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const pdf = data?.clientRecapDraftPdf;
      if (!pdf?.ok || !pdf.pdfBase64) {
        showAlert(pdf?.reason || "The PDF could not be made.", "error");
        return;
      }
      downloadPdf(pdf.pdfBase64, pdf.filename || "client-recap.pdf");
    } catch {
      showAlert("The PDF could not be made. Try again.", "error");
    } finally {
      setDownloading(false);
    }
  };

  const downloadPptx = async () => {
    if (downloadingPptx || !draft) return;
    setDownloadingPptx(true);
    try {
      let latest = draft;
      if (dirty && canEdit) {
        if (!(await save())) return;
        const reloaded = await load();
        if (reloaded) latest = reloaded;
      }
      const visibleQuotes =
        latest.quoteChoices.length > 0
          ? latest.quoteChoices
              .filter((q) => !hiddenQuotes.includes(q.text))
              .map((q) => q.text)
          : latest.quotes;
      const { downloadClientRecapDeckPptx } = await import("./clientRecapDeckPptx");
      const slideCount = await downloadClientRecapDeckPptx({
        title: title.trim() || latest.title,
        tenantName: latest.tenantName,
        period: latest.period,
        summary: summary.trim() || latest.summary,
        takeaways: cleanTakeaways(takeaways),
        deckNumbers: latest.deckNumbers,
        noProductNote: latest.noProductNote,
        weeks: latest.weeks,
        stores: latest.stores,
        states: latest.states,
        quotes: visibleQuotes,
        photos,
        nextSteps: cleanNextSteps(nextSteps),
      });
      showAlert(`Downloaded ${slideCount}-slide PowerPoint (.pptx).`, "success");
    } catch {
      showAlert("The PowerPoint (.pptx) could not be made. Try again.", "error");
    } finally {
      setDownloadingPptx(false);
    }
  };

  const copyEmailSummary = async () => {
    if (!draft) return;
    const text = buildClientEmailSummary({
      title: title.trim() || draft.title,
      tenantName: draft.tenantName,
      period: draft.period,
      deckNumbers: draft.deckNumbers,
      summary: summary.trim() || draft.summary,
      takeaways,
      nextSteps,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedSummary(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedSummary(false);
        copyTimerRef.current = null;
      }, 2200);
      showAlert("Copied client-ready email summary to clipboard.", "success");
    } else {
      showAlert("Couldn't copy email summary to clipboard.", "error");
    }
  };

  if (loadError) {
    return (
      <Layout>
        <div className="spark-empty spark-scale">
          <h1 className="spark-title text-2xl font-semibold">{loadError}</h1>
          <Link to="/reports/client-recap" className="spark-btn-ghost mt-4">
            Back to decks
          </Link>
        </div>
      </Layout>
    );
  }
  if (!draft) {
    return (
      <Layout>
        <DraftEditorSkeleton />
      </Layout>
    );
  }

  const dashboard = Object.fromEntries(draft.numbers.map((n) => [n.label, n.value]));
  const keptCount = draft.leftOutVisits.filter((v) => keptVisits.includes(v.key)).length;

  return (
    <Layout>
      <div className="space-y-5 max-w-5xl spark-scale">
        <SparkPageHeader
          title="Client recap deck"
          support={`${draft.tenantName} · ${draft.period}`}
          action={
            <>
              {canEdit ? (
                <button
                  type="button"
                  className="spark-btn-ghost"
                  onClick={() => void save()}
                  disabled={!dirty || saving}
                >
                  {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
                </button>
              ) : null}
              <button
                type="button"
                data-testid="client-recap-copy-email-summary-btn"
                className="spark-btn-ghost"
                onClick={() => void copyEmailSummary()}
                disabled={saving}
                title="Copy a client-ready email summary with metrics, takeaways, and next steps"
              >
                {copiedSummary ? (
                  <Check size={14} strokeWidth={2} />
                ) : (
                  <Copy size={14} strokeWidth={1.75} />
                )}
                {copiedSummary ? "Copied summary" : "Copy email summary"}
              </button>
              <button
                type="button"
                className="spark-btn-ghost"
                onClick={() => void downloadPptx()}
                disabled={downloadingPptx || downloading || saving}
              >
                {downloadingPptx ? "Preparing .pptx…" : "Download .pptx"}
              </button>
              <button
                type="button"
                className="spark-btn-ghost"
                onClick={() => void download()}
                disabled={downloading || downloadingPptx || saving}
              >
                {downloading ? "Preparing PDF…" : "Download PDF"}
              </button>
            </>
          }
        />
        <p className="text-sm sm:hidden" style={secondary}>
          {draft.tenantName} · {draft.period}
        </p>

        {/* Where the deck is: being written, staff draft, or shared. */}
        <div className="spark-card p-5">
          <div className="flex items-center gap-3 flex-wrap">
            <StatusPill status={draft.status} />
            {draft.status === "ready" && draft.readyAt ? (
              <span className="text-xs" style={meta}>
                Since {shortDay(draft.readyAt)}
              </span>
            ) : null}
            <div className="ml-auto flex items-center gap-2 flex-wrap">
              {draft.status === "draft" ? (
                <>
                  <button
                    type="button"
                    className="spark-btn-ghost"
                    onClick={() => void setStatus("ready", false)}
                    disabled={sharing || saving}
                  >
                    {sharingMode === "silent" ? "Marking ready…" : "Mark Ready"}
                  </button>
                  <button
                    type="button"
                    className="spark-btn-primary"
                    onClick={() => void setStatus("ready", true)}
                    disabled={sharing || saving}
                  >
                    {sharingMode === "notify"
                      ? "Sharing & notifying…"
                      : "Mark Ready & Notify Client"}
                  </button>
                </>
              ) : draft.status === "ready" ? (
                <button
                  type="button"
                  className="spark-btn-ghost"
                  onClick={() => void setStatus("draft", false)}
                  disabled={sharing}
                >
                  {sharingMode === "draft" ? "Saving…" : "Back to draft"}
                </button>
              ) : null}
            </div>
          </div>
          <p className="text-sm mt-3 mb-0" style={secondary}>
            {statusNote(draft.status)}
          </p>
          {draft.buildNote ? (
            <p className="text-sm mt-2 mb-0" style={{ color: "var(--spark-flag-ink)" }}>
              {draft.buildNote}
            </p>
          ) : null}
        </div>

        <fieldset disabled={!canEdit} className="space-y-5 m-0 p-0 border-0 min-w-0">
          <div className="spark-card p-5">
            <Label htmlFor="draft-title">Title on the cover</Label>
            <input
              id="draft-title"
              type="text"
              value={title}
              maxLength={160}
              onChange={(e) => setTitle(e.target.value)}
              className="spark-input w-full rounded-lg px-3 py-2 text-sm min-h-[38px]"
            />
          </div>

          <div className="spark-card p-5">
            <SectionTitle>Headline numbers</SectionTitle>
            <p className="text-xs mt-1" style={meta}>
              What the deck prints. Totals are the dashboard's for these dates, taken when the deck
              was made
              {dashboard["Approved recaps"] !== undefined
                ? ` (${dashboard["Approved recaps"].toLocaleString("en-US")} approved recaps)`
                : ""}
              . To pick up newly approved recaps, start a new deck.
            </p>
            <dl className="grid gap-x-6 gap-y-4 grid-cols-2 sm:grid-cols-4 mt-4 mb-0">
              {draft.deckNumbers.map((n) => (
                <div key={n.label}>
                  <dd
                    className="text-2xl font-semibold m-0"
                    style={{ color: "var(--spark-text)", fontVariantNumeric: "tabular-nums" }}
                  >
                    {n.value.toLocaleString("en-US")}
                  </dd>
                  <dt className="text-xs" style={meta}>
                    {n.label}
                  </dt>
                </div>
              ))}
            </dl>
            {draft.noProductNote ? (
              <p className="text-sm mt-4 mb-0" style={secondary}>
                {draft.noProductNote}
              </p>
            ) : null}
          </div>

          {draft.leftOutVisits.length > 0 || draft.visitsToCheck.length > 0 ? (
            <div className="spark-card p-5">
              <SectionTitle>No-product visits</SectionTitle>
              <p className="text-xs mt-1" style={meta}>
                A visit that recorded nothing and either says there was no product or has no notes
                is left out of the demo count. Totals do not change. Read each one: if the store
                did have product (a photo of a stocked shelf, say), tick it to count it as a demo.
                The deck lists left-out visits by date, store and reason only, never the notes.
              </p>
              {draft.leftOutVisits.length > 0 ? (
                <>
                  <p className="text-sm font-semibold mt-4 mb-1" style={{ color: "var(--spark-text)" }}>
                    Left out ({draft.leftOutVisits.length - keptCount} of {draft.leftOutVisits.length})
                  </p>
                  <ul className="list-none p-0 m-0">
                    {draft.leftOutVisits.map((v) => (
                      <VisitRow
                        key={v.key}
                        visit={v}
                        toggle={{
                          checked: keptVisits.includes(v.key),
                          onChange: (on) => setKeptVisits((cur) => toggleIn(cur, v.key, on)),
                        }}
                      />
                    ))}
                  </ul>
                  <p className="text-xs mt-2 mb-0" style={meta}>
                    Ticked visits count as demos.
                  </p>
                </>
              ) : null}
              {draft.visitsToCheck.length > 0 ? (
                <>
                  <p className="text-sm font-semibold mt-5 mb-1" style={{ color: "var(--spark-text)" }}>
                    Counted, but worth a look ({draft.visitsToCheck.length})
                  </p>
                  <ul className="list-none p-0 m-0">
                    {draft.visitsToCheck.map((v) => (
                      <VisitRow key={v.key} visit={v} />
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          ) : null}

          <div className="spark-card p-5 space-y-4">
            <div>
              <SectionTitle>Summary and takeaways</SectionTitle>
              <p className="text-xs mt-1" style={meta}>
                {draft.status === "building"
                  ? "Built from the numbers for now. The written version replaces it when it is ready."
                  : textSourceNote(draft.textSource)}
              </p>
            </div>
            <div>
              <Label htmlFor="draft-summary">Summary</Label>
              <textarea
                id="draft-summary"
                value={summary}
                rows={5}
                onChange={(e) => setSummary(e.target.value)}
                className="spark-input w-full rounded-lg px-3 py-2 text-sm leading-relaxed resize-y"
              />
            </div>
            <div>
              <p className="text-xs mb-1" style={meta}>
                Takeaways
              </p>
              <LineList
                label="Takeaway"
                lines={takeaways}
                max={MAX_TAKEAWAYS}
                addLabel="Add a takeaway"
                onChange={setTakeaways}
              />
            </div>
          </div>

          <div className="spark-card p-5">
            <SectionTitle>Next steps</SectionTitle>
            <p className="text-xs mt-1 mb-3" style={meta}>
              Optional. Printed on their own page when there are any. Suggested from the numbers and
              comments; keep only what Ignite will stand behind.
            </p>
            <LineList
              label="Next step"
              lines={nextSteps}
              max={MAX_NEXT_STEPS}
              addLabel="Add a next step"
              onChange={setNextSteps}
            />
          </div>

          <div className="spark-card p-5">
            <div className="flex items-center gap-3 flex-wrap">
              <SectionTitle>Photos</SectionTitle>
              <span className="text-xs" style={meta}>
                {photos.length} of {MAX_DRAFT_PHOTOS}. The first one is the cover. Receipts,
                screenshots, unusable shots and photos from no-product visits are never used.
              </span>
              <button
                type="button"
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold ml-auto"
                onClick={() => setPicking((v) => !v)}
              >
                {picking ? "Close" : "Add photos"}
              </button>
            </div>
            {photos.length === 0 ? (
              <p className="text-sm mt-3" style={meta}>
                No photos yet. Add some, or download the PDF without them.
              </p>
            ) : (
              <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 list-none p-0 mt-4 mb-0">
                {photos.map((p, i) => (
                  <li key={p.id}>
                    <RecapPhotoImg
                      displayUrl={p.url}
                      rawUrl={p.url}
                      width={400}
                      alt={p.caption || p.category || "Field photo"}
                      className="w-full aspect-[4/3] block"
                      style={{
                        borderRadius: "var(--spark-radius-control, 8px)",
                        border: "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    />
                    <p
                      className="text-xs mt-1.5 font-semibold truncate"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {i === 0 ? "Cover" : p.caption || p.category || "Field photo"}
                    </p>
                    <p className="text-xs truncate" style={meta}>
                      {photoPlace(p) || p.category}
                    </p>
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2 !py-1 !text-[11px] disabled:opacity-40"
                        disabled={i === 0}
                        onClick={() => setPhotos((cur) => moveItem(cur, i, -1))}
                      >
                        Earlier
                      </button>
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2 !py-1 !text-[11px] disabled:opacity-40"
                        disabled={i === photos.length - 1}
                        onClick={() => setPhotos((cur) => moveItem(cur, i, 1))}
                      >
                        Later
                      </button>
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2 !py-1 !text-[11px]"
                        onClick={() => setPhotos((cur) => cur.filter((x) => x.id !== p.id))}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {picking && canEdit ? (
              <PhotoPicker
                tenantId={draft.tenantId}
                startDate={draft.startDate}
                endDate={draft.endDate}
                chosen={photos}
                onAdd={(p) => setPhotos((cur) => addPhoto(cur, p))}
                onClose={() => setPicking(false)}
              />
            ) : null}
          </div>

          {draft.quoteChoices.length > 0 ? (
            <div className="spark-card p-5">
              <SectionTitle>What consumers said</SectionTitle>
              <p className="text-xs mt-1" style={meta}>
                As noted on approved recaps, trimmed for length, never reworded. The deck prints
                up to six; leave out any that should not go to the brand.
              </p>
              <ul className="list-none p-0 m-0 mt-3 space-y-2">
                {draft.quoteChoices.map((q) => {
                  const hidden = hiddenQuotes.includes(q.text);
                  return (
                    <li key={q.text} className="flex items-start gap-3">
                      <span
                        className="text-sm pl-3 flex-1"
                        style={{
                          ...(hidden ? meta : secondary),
                          borderLeft: "2px solid var(--spark-border)",
                          textDecoration: hidden ? "line-through" : "none",
                        }}
                      >
                        {q.text}
                      </span>
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                        onClick={() => setHiddenQuotes((cur) => toggleIn(cur, q.text, !hidden))}
                      >
                        {hidden ? "Put back" : "Leave out"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </fieldset>

        <p className="text-xs" style={meta}>
          <Link
            to="/reports/client-recap"
            className="underline"
            style={{ color: "inherit" }}
            onClick={(e) => {
              if (!hasUnsavedChanges) return;
              e.preventDefault();
              setPendingLeaveTo("/reports/client-recap");
            }}
          >
            All decks
          </Link>
        </p>
      </div>
      {pendingLeaveTo ? (
        <SparkConfirm
          kicker="Unsaved changes"
          title="Leave without saving?"
          body="Your edits to this client recap deck have not been saved yet. Leaving now will discard them."
          confirmLabel="Leave without saving"
          cancelLabel="Keep editing"
          tone="default"
          onConfirm={() => {
            const dest = pendingLeaveTo;
            setPendingLeaveTo(null);
            navigate(dest);
          }}
          onCancel={() => setPendingLeaveTo(null)}
        />
      ) : null}
    </Layout>
  );
};

/**
 * Client recap deck, staff side: numbers from the dashboard roll-ups with
 * no-product visits left out of the demo count, the best photos, consumer
 * quotes, a short summary, takeaways and next steps. Staff edit it, then
 * mark it ready; only then can the brand's users download it from their
 * program report. Nothing here emails anyone. Needs clientRecapDraft and
 * setClientRecapDeckStatus on the server.
 */
const SparkClientRecapDraft: React.FC = () => {
  const { uuid } = useParams<{ uuid?: string }>();
  const { isClient } = useSparkRole();
  if (isClient) return <StaffOnly />;
  return uuid ? <Editor key={uuid} uuid={uuid} /> : <StartDraft />;
};

export default SparkClientRecapDraft;
