import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  BellRing,
  Check,
  MapPin,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkConfirm from "@/shared/SparkConfirm";
import { US_STATES, normalizeTerritoryChains, normalizeTerritoryStates } from "@/shared/usStates";
import { MyNotificationPreferencesQuery } from "@/api/queries/MyNotificationPreferencesQuery";
import type { MyNotificationPreferencesQuery as QueryType } from "@api/queries/__generated__/MyNotificationPreferencesQuery.graphql";
import { SetMyNotificationPreferenceMutation } from "@/api/mutations/SetMyNotificationPreferenceMutation";
import type { SetMyNotificationPreferenceMutation as MutationType } from "@api/mutations/__generated__/SetMyNotificationPreferenceMutation.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  applyEmailPref,
  emailPrefsAlwaysSentNote,
  emailPrefsAudience,
  emailPrefsSummary,
  type EmailPref,
  type EmailPrefAudience,
} from "./emailPrefs";
import {
  CLIENT_WEBHOOK_EVENTS,
  DEFAULT_WEBHOOK_EVENTS,
  POPULAR_US_STATES,
  SUGGESTED_RETAILERS,
  deleteClientChannelWebhook,
  detectWebhookProvider,
  fetchClientChannelWebhooks,
  fetchMyDigestTerritoryScope,
  formatWebhookDeliveryStatus,
  formatWebhookProviderLabel,
  parseRetailerTokens,
  parseStateTokens,
  saveMyDigestTerritoryScope,
  testClientChannelWebhook,
  toggleListValue,
  upsertClientChannelWebhook,
  type ClientChannelWebhook,
} from "./digestTerritoryAndWebhooks";
import { useViewOnly } from "@/hooks/useViewOnly";

type EmailPrefsTab = "alerts" | "territory" | "channels";

const EMAIL_PREFS_TABS: readonly LeafTabOption<EmailPrefsTab>[] = [
  { key: "alerts", label: "Email alerts" },
  { key: "territory", label: "Digest territory" },
  { key: "channels", label: "Team channels" },
];

function parseEmailPrefsTab(raw: string | null): EmailPrefsTab {
  if (raw === "territory" || raw === "channels" || raw === "alerts") {
    return raw;
  }
  return "alerts";
}

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;
const FIELD = {
  background: "var(--spark-surface)",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
} as const;

const List: React.FC<{ audience: EmailPrefAudience }> = ({ audience }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const data = useLazyLoadQuery<QueryType>(
    MyNotificationPreferencesQuery,
    { audience },
    { fetchPolicy: "store-and-network" },
  );
  const [prefs, setPrefs] = useState<EmailPref[]>(() => [
    ...data.myNotificationPreferences,
  ]);
  useEffect(() => {
    setPrefs([...data.myNotificationPreferences]);
  }, [data.myNotificationPreferences]);
  const [commit] = useMutation<MutationType>(SetMyNotificationPreferenceMutation);
  const [saving, setSaving] = useState<string | null>(null);

  const toggle = (p: EmailPref) => {
    if (saving) return;
    const next = !p.emailEnabled;
    setSaving(p.category);
    setPrefs((cur) => applyEmailPref(cur, p.category, next));
    const revert = (message: string) => {
      setPrefs((cur) => applyEmailPref(cur, p.category, p.emailEnabled));
      showAlert(message, "error");
    };
    commit({
      variables: { input: { category: p.category, emailEnabled: next } },
      onCompleted: (res) => {
        setSaving(null);
        const r = res.setMyNotificationPreference;
        if (r?.success) {
          setPrefs((cur) => applyEmailPref(cur, r.category, r.emailEnabled));
          showAlert(r.message, "success");
        } else {
          revert(r?.message || "Couldn't save that. Try again.");
        }
      },
      onError: () => {
        setSaving(null);
        revert("Couldn't save that. Try again.");
      },
    });
  };

  return (
    <>
      <p className="text-sm mb-4" style={META}>
        {emailPrefsSummary(prefs)}
      </p>
      <ul className="spark-card divide-y" style={{ borderColor: "var(--spark-border)" }}>
        {prefs.map((p) => (
          <li
            key={p.category}
            className="flex items-center justify-between gap-4 p-4"
            style={{ borderColor: "var(--spark-border)" }}
          >
            <div
              className="min-w-0 flex-1 cursor-pointer select-none"
              onClick={() => {
                if (saving === null) toggle(p);
              }}
            >
              <span className="block text-sm font-semibold">{p.label}</span>
              <span className="block text-xs" style={META}>
                {p.description}
              </span>
            </div>
            <InkSwitch
              size="md"
              checked={p.emailEnabled}
              onChange={() => toggle(p)}
              disabled={saving !== null}
              ariaLabel={p.label}
              className="shrink-0"
            />
          </li>
        ))}
      </ul>
    </>
  );
};

/* ───────── Section 1: Territory Filter for Digests & Recap Alerts ───────── */

const DigestTerritoryScopeCard: React.FC = () => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedStates, setSavedStates] = useState<string[]>([]);
  const [savedRetailers, setSavedRetailers] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [retailers, setRetailers] = useState<string[]>([]);
  const [customStateInput, setCustomStateInput] = useState("");
  const [retailerInput, setRetailerInput] = useState("");
  const [showAllStates, setShowAllStates] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchMyDigestTerritoryScope()
      .then((scope) => {
        if (cancelled) return;
        setSavedStates(scope.states);
        setSavedRetailers(scope.retailers);
        setStates(scope.states);
        setRetailers(scope.retailers);
      })
      .catch(() => {
        /* keep empty nationwide default if endpoint unavailable */
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty = useMemo(
    () =>
      JSON.stringify(states) !== JSON.stringify(savedStates) ||
      JSON.stringify(retailers) !== JSON.stringify(savedRetailers),
    [states, savedStates, retailers, savedRetailers],
  );

  const handleAddCustomStates = () => {
    const parsed = parseStateTokens(customStateInput);
    if (parsed.length === 0) {
      showAlert("Enter valid 2-letter US state codes (e.g. TX, CA, FL).", "warning");
      return;
    }
    setStates((prev) => normalizeTerritoryStates([...prev, ...parsed]));
    setCustomStateInput("");
  };

  const handleAddRetailers = () => {
    const parsed = parseRetailerTokens(retailerInput);
    if (parsed.length === 0) return;
    setRetailers((prev) => normalizeTerritoryChains([...prev, ...parsed]));
    setRetailerInput("");
  };

  const handleSave = async () => {
    if (saving) return;
    // Also absorb any unsubmitted retailer/state text typed into the inputs.
    const nextStates = customStateInput.trim()
      ? normalizeTerritoryStates([...states, ...parseStateTokens(customStateInput)])
      : states;
    const nextRetailers = retailerInput.trim()
      ? normalizeTerritoryChains([...retailers, ...parseRetailerTokens(retailerInput)])
      : retailers;

    setSaving(true);
    try {
      const res = await saveMyDigestTerritoryScope({
        states: nextStates,
        retailers: nextRetailers,
      });
      setStates(res.scope.states);
      setRetailers(res.scope.retailers);
      setSavedStates(res.scope.states);
      setSavedRetailers(res.scope.retailers);
      setCustomStateInput("");
      setRetailerInput("");
      showAlert(res.message, "success");
    } catch (e) {
      showAlert(
        e instanceof Error ? e.message : "Couldn't save territory filter.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const statePool = showAllStates
    ? US_STATES.map((s) => s.code)
    : POPULAR_US_STATES;

  const isNationwide = states.length === 0 && retailers.length === 0;

  if (loading) {
    return <PanelSkeleton label="Loading territory filters" />;
  }

  return (
    <section
      aria-label="Territory filter for digests and recap alerts"
      className="spark-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <MapPin size={15} strokeWidth={1.75} style={SECONDARY} />
            <h2 className="text-base font-bold m-0">
              Territory Filter for Digests &amp; Recap Alerts
            </h2>
          </div>
          <p className="text-xs m-0 leading-relaxed" style={META}>
            Narrow weekly digests and recap-approved emails to specific states or retail chains.
            Leave both empty to receive alerts for all territories nationwide.
          </p>
        </div>
        <span
          className="px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0"
          style={
            isNationwide
              ? {
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }
              : {
                  background: "var(--spark-ok-bg)",
                  color: "var(--spark-ok-ink)",
                  border: "1px solid var(--spark-ok-border)",
                }
          }
        >
          {isNationwide
            ? "All territories"
            : `${states.length} state${states.length === 1 ? "" : "s"} · ${retailers.length} retailer${retailers.length === 1 ? "" : "s"}`}
        </span>
      </div>

      <div className="space-y-4">
          {/* US States multi-select */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span
                className="mono text-xs uppercase tracking-[0.14em] font-semibold"
                style={META}
              >
                US States ({states.length === 0 ? "All" : `${states.length} selected`})
              </span>
              <button
                type="button"
                onClick={() => setShowAllStates((v) => !v)}
                className="text-xs font-medium underline cursor-pointer bg-transparent border-0 p-0"
                style={SECONDARY}
              >
                {showAllStates ? "Show top markets" : "Show all 50 states"}
              </button>
            </div>

            {states.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {states.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setStates((cur) => cur.filter((s) => s !== code))}
                    aria-label={`Remove state ${code}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }}
                  >
                    {code}
                    <X size={11} strokeWidth={1.75} />
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-1.5">
              {statePool.map((code) => {
                const selected = states.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      setStates((cur) =>
                        normalizeTerritoryStates(toggleListValue(cur, code)),
                      )
                    }
                    className={`pill-btn ${selected ? "on" : ""}`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={customStateInput}
                onChange={(e) => setCustomStateInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomStates();
                  }
                }}
                placeholder="Add state codes (e.g. NV, UT, MN)"
                aria-label="Custom US state codes"
                className="px-3 py-1.5 rounded-lg text-xs flex-1 min-w-0"
                style={FIELD}
              />
              <button
                type="button"
                onClick={handleAddCustomStates}
                className="spark-btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={FIELD}
              >
                Add
              </button>
            </div>
          </div>

          {/* Retailer / Chain tags */}
          <div
            className="pt-3 space-y-2"
            style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
          >
            <span
              className="block mono text-xs uppercase tracking-[0.14em] font-semibold"
              style={META}
            >
              Retailers / Chains (
              {retailers.length === 0 ? "All" : `${retailers.length} selected`})
            </span>

            {retailers.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {retailers.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() =>
                      setRetailers((cur) => cur.filter((r) => r !== name))
                    }
                    aria-label={`Remove retailer ${name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer"
                    style={{
                      background: "var(--spark-info-bg, var(--spark-surface-2))",
                      color: "var(--spark-info-ink, var(--spark-text))",
                      border: "1px solid var(--spark-info-border, var(--spark-border))",
                    }}
                  >
                    {name}
                    <X size={11} strokeWidth={1.75} />
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={retailerInput}
                onChange={(e) => setRetailerInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    handleAddRetailers();
                  }
                }}
                placeholder="Add retailer or chain (e.g. Total Wine, Whole Foods, H-E-B)"
                aria-label="Retailer or chain filter"
                className="px-3 py-1.5 rounded-lg text-xs flex-1 min-w-0"
                style={FIELD}
              />
              <button
                type="button"
                onClick={handleAddRetailers}
                disabled={!retailerInput.trim()}
                className="spark-btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={FIELD}
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs" style={META}>
                Quick add:
              </span>
              {SUGGESTED_RETAILERS.filter(
                (r) => !retailers.some((x) => x.toLowerCase() === r.toLowerCase()),
              ).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() =>
                    setRetailers((cur) => normalizeTerritoryChains([...cur, r]))
                  }
                  className="px-2 py-0.5 rounded-full text-xs font-medium cursor-pointer transition"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  + {r}
                </button>
              ))}
            </div>
          </div>

          <div
            className="pt-3 flex flex-wrap items-center justify-between gap-2"
            style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
          >
            <button
              type="button"
              onClick={() => {
                setStates([]);
                setRetailers([]);
                setCustomStateInput("");
                setRetailerInput("");
              }}
              disabled={isNationwide && !customStateInput && !retailerInput}
              className="text-xs font-medium underline cursor-pointer bg-transparent border-0 p-0 disabled:opacity-40"
              style={META}
            >
              Clear all filters (nationwide)
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || (!isDirty && !customStateInput.trim() && !retailerInput.trim())}
              className="spark-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check size={13} strokeWidth={1.75} />
              {saving ? "Saving…" : "Save territory filter"}
            </button>
          </div>
        </div>
    </section>
  );
};

/* ───────── Section 2: Slack & Microsoft Teams Channel Alerts ───────── */

const ClientChannelWebhooksCard: React.FC<{ tenantId: string | null }> = ({
  tenantId,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [permitted, setPermitted] = useState<boolean | null>(null);
  const [webhooks, setWebhooks] = useState<ClientChannelWebhook[]>([]);
  const [loading, setLoading] = useState(Boolean(tenantId));

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingUuid, setEditingUuid] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([...DEFAULT_WEBHOOK_EVENTS]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Per-row action state
  const [testingUuid, setTestingUuid] = useState<string | null>(null);
  const [togglingUuid, setTogglingUuid] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClientChannelWebhook | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadWebhooks = useCallback(async () => {
    if (!tenantId) {
      setPermitted(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchClientChannelWebhooks(tenantId);
      setPermitted(res.permitted);
      setWebhooks(res.webhooks);
    } catch {
      // Gracefully hide if inaccessible / viewer lacks admin permissions.
      setPermitted(false);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadWebhooks();
  }, [loadWebhooks]);

  if (!tenantId) {
    return (
      <section
        aria-label="Slack and Microsoft Teams channel alerts"
        className="spark-card p-5 space-y-1.5"
      >
        <div className="flex items-center gap-1.5">
          <BellRing size={15} strokeWidth={1.75} style={SECONDARY} />
          <h2 className="text-base font-bold m-0">
            Slack &amp; Microsoft Teams Channel Alerts
          </h2>
        </div>
        <p className="text-xs m-0 leading-relaxed" style={META}>
          Select a brand workspace to connect Slack or Microsoft Teams channel alerts.
        </p>
      </section>
    );
  }

  if (loading && webhooks.length === 0) {
    return <PanelSkeleton label="Loading team channels" />;
  }

  if (permitted === false) {
    return (
      <section
        aria-label="Slack and Microsoft Teams channel alerts"
        className="spark-card p-5 space-y-1.5"
      >
        <div className="flex items-center gap-1.5">
          <BellRing size={15} strokeWidth={1.75} style={SECONDARY} />
          <h2 className="text-base font-bold m-0">
            Slack &amp; Microsoft Teams Channel Alerts
          </h2>
        </div>
        <p className="text-xs m-0 leading-relaxed" style={META}>
          Team channel webhooks are managed by workspace admins. Contact your workspace
          administrator to connect a Slack or Microsoft Teams channel.
        </p>
      </section>
    );
  }

  const detectedProvider = detectWebhookProvider(url);

  const openNewForm = () => {
    setEditingUuid(null);
    setName("");
    setUrl("");
    setEvents([...DEFAULT_WEBHOOK_EVENTS]);
    setIsActive(true);
    setEditorOpen(true);
  };

  const openEditForm = (w: ClientChannelWebhook) => {
    setEditingUuid(w.uuid);
    setName(w.name);
    setUrl("");
    setEvents(w.events.length > 0 ? [...w.events] : [...DEFAULT_WEBHOOK_EVENTS]);
    setIsActive(w.isActive);
    setEditorOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || saving) return;
    if (!name.trim()) {
      showAlert("Give this channel webhook a label.", "warning");
      return;
    }
    if (!editingUuid && !url.trim()) {
      showAlert("Paste a Slack or Microsoft Teams incoming webhook URL.", "warning");
      return;
    }
    if (events.length === 0) {
      showAlert("Select at least one event to route.", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await upsertClientChannelWebhook({
        tenantId,
        name,
        webhookUuid: editingUuid,
        url: url.trim() || null,
        events,
        isActive,
      });
      showAlert(res.message, "success");
      setEditorOpen(false);
      setEditingUuid(null);
      await loadWebhooks();
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't save channel webhook.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (w: ClientChannelWebhook) => {
    if (!tenantId || togglingUuid) return;
    setTogglingUuid(w.uuid);
    try {
      const res = await upsertClientChannelWebhook({
        tenantId,
        name: w.name,
        webhookUuid: w.uuid,
        events: w.events,
        isActive: !w.isActive,
      });
      showAlert(
        !w.isActive ? `${w.name} resumed.` : `${w.name} paused.`,
        "success",
      );
      if (res.webhook) {
        setWebhooks((prev) =>
          prev.map((row) => (row.uuid === w.uuid ? res.webhook! : row)),
        );
      } else {
        await loadWebhooks();
      }
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't update webhook status.",
        "error",
      );
    } finally {
      setTogglingUuid(null);
    }
  };

  const handleTest = async (w: ClientChannelWebhook) => {
    if (!tenantId || testingUuid) return;
    setTestingUuid(w.uuid);
    try {
      const res = await testClientChannelWebhook(tenantId, w.uuid);
      showAlert(
        res.httpStatus
          ? `${res.message} (HTTP ${res.httpStatus})`
          : res.message,
        res.success ? "success" : "error",
      );
      if (res.webhook) {
        setWebhooks((prev) =>
          prev.map((row) => (row.uuid === w.uuid ? res.webhook! : row)),
        );
      } else {
        await loadWebhooks();
      }
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't send test card.",
        "error",
      );
    } finally {
      setTestingUuid(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!tenantId || !deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const msg = await deleteClientChannelWebhook(tenantId, deleteTarget.uuid);
      showAlert(msg, "success");
      setWebhooks((prev) => prev.filter((row) => row.uuid !== deleteTarget.uuid));
      setDeleteTarget(null);
    } catch (err) {
      showAlert(
        err instanceof Error ? err.message : "Couldn't remove channel webhook.",
        "error",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      aria-label="Slack and Microsoft Teams channel alerts"
      className="spark-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <BellRing size={15} strokeWidth={1.75} style={SECONDARY} />
            <h2 className="text-base font-bold m-0">
              Slack &amp; Microsoft Teams Channel Alerts
            </h2>
          </div>
          <p className="text-xs m-0 leading-relaxed" style={META}>
            Route formatted field cards straight into a Slack or Microsoft Teams channel using an
            Incoming Webhook URL.
          </p>
        </div>

        {!editorOpen ? (
          <button
            type="button"
            onClick={openNewForm}
            className="spark-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus size={13} strokeWidth={1.75} />
            Add channel
          </button>
        ) : null}
      </div>

      {editorOpen ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl p-4 space-y-3.5"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold m-0">
              {editingUuid ? "Edit channel webhook" : "Connect Slack or Teams channel"}
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditorOpen(false);
                setEditingUuid(null);
              }}
              aria-label="Cancel webhook edit"
              className="p-1 rounded-lg cursor-pointer"
              style={META}
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="block text-xs font-semibold">Channel label</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. #field-marketing-alerts"
                className="w-full px-3 py-2 rounded-lg text-xs"
                style={FIELD}
              />
            </label>

            <label className="space-y-1 block">
              <span className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span>
                  Incoming Webhook URL{editingUuid ? " (leave blank to keep)" : ""}
                </span>
                {detectedProvider !== "unknown" ? (
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-semibold"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }}
                  >
                    {formatWebhookProviderLabel(detectedProvider)} detected
                  </span>
                ) : null}
              </span>
              <input
                type="url"
                required={!editingUuid}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/… or Teams webhook URL"
                className="w-full px-3 py-2 rounded-lg text-xs mono"
                style={FIELD}
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold">Events to post</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CLIENT_WEBHOOK_EVENTS.map((ev) => {
                const checked = events.includes(ev.key);
                return (
                  <label
                    key={ev.key}
                    className="flex items-start gap-2.5 p-2.5 rounded-lg cursor-pointer"
                    style={{
                      background: "var(--spark-surface)",
                      border: checked
                        ? "1px solid var(--spark-text)"
                        : "1px solid var(--spark-border)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setEvents((cur) => toggleListValue(cur, ev.key))
                      }
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] transition-colors"
                      style={
                        checked
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                              border: "1px solid var(--spark-lime)",
                            }
                          : {
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }
                      }
                    >
                      {checked ? <Check size={11} strokeWidth={1.75} /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{ev.label}</span>
                      <span className="block text-xs" style={META}>
                        {ev.detail}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <InkSwitch
              size="sm"
              checked={isActive}
              onChange={setIsActive}
              ariaLabel="Channel alert status"
              label={
                <span className="text-xs font-medium">
                  {isActive ? "Active" : "Paused"}
                </span>
              }
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditorOpen(false);
                  setEditingUuid(null);
                }}
                className="spark-btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={FIELD}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="spark-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                {saving ? "Saving…" : editingUuid ? "Save changes" : "Connect channel"}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {webhooks.length === 0 ? (
        <div
          className="rounded-xl p-4 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px dashed var(--spark-border)",
            color: "var(--spark-text-meta)",
          }}
        >
          No Slack or Microsoft Teams channels connected yet. Click{" "}
          <strong style={{ color: "var(--spark-text)" }}>Add channel</strong> to start routing
          recap approvals and shelf OOS alerts automatically.
        </div>
      ) : (
        <ul className="space-y-2.5 m-0 p-0 list-none">
          {webhooks.map((w) => {
            const providerLabel = formatWebhookProviderLabel(
              w.provider || detectWebhookProvider(w.url),
            );
            const delivery = formatWebhookDeliveryStatus(w);
            return (
              <li
                key={w.uuid}
                className="rounded-xl p-4 space-y-2.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{w.name}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-xs font-semibold"
                        style={{
                          background: "var(--spark-info-bg, var(--spark-surface))",
                          color: "var(--spark-info-ink, var(--spark-text))",
                          border: "1px solid var(--spark-info-border, var(--spark-border))",
                        }}
                      >
                        {providerLabel}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-xs font-semibold"
                        style={
                          w.isActive
                            ? {
                                background: "var(--spark-ok-bg)",
                                color: "var(--spark-ok-ink)",
                                border: "1px solid var(--spark-ok-border)",
                              }
                            : {
                                background: "var(--spark-surface)",
                                color: "var(--spark-text-meta)",
                                border: "1px solid var(--spark-border)",
                              }
                        }
                      >
                        {w.isActive ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="mono text-xs truncate m-0" style={META}>
                      {w.urlPreview || w.url}
                    </p>
                  </div>

                  <span
                    className="text-xs font-medium shrink-0"
                    style={{
                      color:
                        delivery.tone === "warn"
                          ? "var(--spark-danger-ink, var(--spark-orange))"
                          : delivery.tone === "ok"
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text-meta)",
                    }}
                  >
                    {delivery.label}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {w.events.map((evKey) => {
                    const meta = CLIENT_WEBHOOK_EVENTS.find((e) => e.key === evKey);
                    return (
                      <span
                        key={evKey}
                        className="px-2 py-0.5 rounded-md text-xs font-medium"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        {meta?.label ?? evKey}
                      </span>
                    );
                  })}
                </div>

                <div
                  className="pt-2.5 flex flex-wrap items-center justify-between gap-2"
                  style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                >
                  <button
                    type="button"
                    disabled={togglingUuid === w.uuid}
                    onClick={() => void handleToggleActive(w)}
                    className="spark-btn-ghost min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-semibold"
                  >
                    {togglingUuid === w.uuid
                      ? "Updating…"
                      : w.isActive
                        ? "Pause"
                        : "Resume"}
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={testingUuid === w.uuid}
                      onClick={() => void handleTest(w)}
                      className="spark-btn-ghost min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-semibold"
                    >
                      <Send size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>{testingUuid === w.uuid ? "Sending…" : "Send Test Card"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(w)}
                      className="spark-btn-ghost min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-semibold"
                    >
                      <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(w)}
                      className="spark-btn-ghost min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-semibold"
                      style={{
                        color: "var(--spark-danger-ink, var(--spark-orange))",
                      }}
                    >
                      <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {deleteTarget ? (
        <SparkConfirm
          title={`Remove "${deleteTarget.name}"?`}
          body="Spark will stop delivering alerts to this channel immediately. You can reconnect it anytime."
          confirmLabel="Hold to remove"
          tone="danger"
          busy={deleting}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </section>
  );
};

/**
 * A person's own email choices, digest territory scope, and workspace
 * Slack/Teams channel alert routing.
 */
const SparkEmailPreferences: React.FC = () => {
  const email = useAuthStore((s) => s.user?.email);
  const tenantId = useAuthStore((s) => s.tenantId);
  const { isClient } = useSparkRole();
  const audience = emailPrefsAudience(isClient);
  const [searchParams, setSearchParams] = useSearchParams();
  // Team channels belong to the whole brand, so a view-only login skips them.
  const viewOnly = useViewOnly();
  const requestedTab = parseEmailPrefsTab(searchParams.get("tab"));
  const activeTab =
    viewOnly && requestedTab === "channels" ? "alerts" : requestedTab;

  const handleTabChange = useCallback(
    (next: EmailPrefsTab) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === "alerts") {
            params.delete("tab");
          } else {
            params.set("tab", next);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return (
    <Layout>
      <div className="max-w-3xl space-y-6">
        <SparkPageHeader
          title="Email preferences"
          eyebrow="Account"
          support={
            viewOnly
              ? "Choose which emails Spark sends you, and scope digests by territory."
              : email
              ? `Choose which emails Spark sends to ${email}, scope digests by territory, and connect team channel alerts.`
              : "Choose which emails Spark sends you, scope digests by territory, and connect team channel alerts."
          }
        />

        <div className="max-w-full overflow-x-auto spark-scroll-fade">
          <LeafTabs<EmailPrefsTab>
            ariaLabel="Email preference sections"
            value={activeTab}
            onChange={handleTabChange}
            options={
              viewOnly
                ? EMAIL_PREFS_TABS.filter((t) => t.key !== "channels")
                : EMAIL_PREFS_TABS
            }
          />
        </div>

        {activeTab === "alerts" ? (
          <div>
            <ErrorBoundary
              fallback={
                <div className="spark-card p-5 text-sm" style={META}>
                  Couldn&apos;t load your email preferences. Refresh to try again.
                </div>
              }
            >
              <Suspense fallback={<PanelSkeleton label="Loading email preferences" />}>
                <List audience={audience} />
              </Suspense>
            </ErrorBoundary>
            <p className="text-xs mt-3" style={META}>
              {emailPrefsAlwaysSentNote(isClient)}
            </p>
          </div>
        ) : activeTab === "territory" ? (
          <DigestTerritoryScopeCard />
        ) : (
          <ClientChannelWebhooksCard tenantId={tenantId ? String(tenantId) : null} />
        )}
      </div>
    </Layout>
  );
};

export default SparkEmailPreferences;
