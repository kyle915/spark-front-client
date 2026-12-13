/**
 * Outbound Webhooks Studio (`recap.approved`, `request.created`,
 * `shelf.oos_detected`, `event.completed`, `shift.noshow`, `invoice.sent`,
 * `case_drop.delivered`, `pos.import_completed`).
 *
 * Mounted alongside the official Spark MCP Connector on `/ai-connector` so
 * technical brands can wire HubSpot, Klaviyo, Airtable, or Zapier with
 * HMAC-SHA256 signed payloads, automatic exponential retries & auto-pause
 * protection, 1-click test deliveries, delivery replay, payload/response
 * inspection, endpoint editing, and confirmed secret rotation / deletion.
 */

import React, { Suspense, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  KeyRound,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import {
  LAYER_PRIORITY,
  useDismissableLayer,
  useEscapeClose,
} from "@/hooks/useEscapeClose";
import SparkConfirm from "@/shared/SparkConfirm";
import {
  detectWebhookWireFormat,
  webhookFormatBadgeLabel,
} from "./webhookFormatBadge";
import { WorkspaceWebhooksQuery } from "@/api/queries/SavedViewsWebhooksQueries";
import {
  CreateWebhookEndpointMutation,
  DeleteWebhookEndpointMutation,
  ReplayWebhookDeliveryMutation,
  RotateWebhookSecretMutation,
  SendTestWebhookMutation,
  UpdateWebhookEndpointMutation,
} from "@/api/mutations/SavedViewsWebhooksMutations";
import type { SavedViewsWebhooksQueriesWorkspaceWebhooksQuery as WebhooksQueryType } from "@/api/queries/__generated__/SavedViewsWebhooksQueriesWorkspaceWebhooksQuery.graphql";
import type { SavedViewsWebhooksMutationsCreateWebhookEndpointMutation as CreateType } from "@/api/mutations/__generated__/SavedViewsWebhooksMutationsCreateWebhookEndpointMutation.graphql";
import type { SavedViewsWebhooksMutationsUpdateWebhookEndpointMutation as UpdateType } from "@/api/mutations/__generated__/SavedViewsWebhooksMutationsUpdateWebhookEndpointMutation.graphql";
import type { SavedViewsWebhooksMutationsRotateWebhookSecretMutation as RotateType } from "@/api/mutations/__generated__/SavedViewsWebhooksMutationsRotateWebhookSecretMutation.graphql";
import type { SavedViewsWebhooksMutationsDeleteWebhookEndpointMutation as DeleteType } from "@/api/mutations/__generated__/SavedViewsWebhooksMutationsDeleteWebhookEndpointMutation.graphql";
import type { SavedViewsWebhooksMutationsSendTestWebhookMutation as TestType } from "@/api/mutations/__generated__/SavedViewsWebhooksMutationsSendTestWebhookMutation.graphql";
import type { SavedViewsWebhooksMutationsReplayWebhookDeliveryMutation as ReplayType } from "@/api/mutations/__generated__/SavedViewsWebhooksMutationsReplayWebhookDeliveryMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const FIELD = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;

function formatJsonPretty(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

type ConfirmAction =
  | { kind: "delete"; epUuid: string; epName: string }
  | { kind: "rotate"; epUuid: string; epName: string }
  | null;

const WebhooksInner: React.FC<{ tenantId: string | null }> = ({ tenantId }) => {
  const [fetchKey, setFetchKey] = useState(0);
  const data = useLazyLoadQuery<WebhooksQueryType>(
    WorkspaceWebhooksQuery,
    { tenantId },
    { fetchPolicy: "store-and-network", fetchKey: `${tenantId ?? "none"}:${fetchKey}` },
  );
  const ws = data?.workspaceWebhooks;

  const [commitCreate, creating] = useMutation<CreateType>(CreateWebhookEndpointMutation);
  const [commitUpdate, updating] = useMutation<UpdateType>(UpdateWebhookEndpointMutation);
  const [commitRotate, rotating] = useMutation<RotateType>(RotateWebhookSecretMutation);
  const [commitDelete, deleting] = useMutation<DeleteType>(DeleteWebhookEndpointMutation);
  const [commitTest, testing] = useMutation<TestType>(SendTestWebhookMutation);
  const [commitReplay, replaying] = useMutation<ReplayType>(ReplayWebhookDeliveryMutation);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUuid, setEditingUuid] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    "recap.approved",
    "shelf.oos_detected",
  ]);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [expandedUuid, setExpandedUuid] = useState<string | null>(null);
  const [inspectedDeliveryUuid, setInspectedDeliveryUuid] = useState<string | null>(null);
  const [replayingUuid, setReplayingUuid] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [openMenuUuid, setOpenMenuUuid] = useState<string | null>(null);
  const openMenuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(
    openMenuUuid !== null,
    () => setOpenMenuUuid(null),
    openMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  const closeForm = () => {
    setFormOpen(false);
    setEditingUuid(null);
    setName("");
    setUrl("");
    setDescription("");
    setSelectedEvents(["recap.approved", "shelf.oos_detected"]);
  };

  useEscapeClose(formOpen, closeForm, {
    priority: LAYER_PRIORITY.FILTER,
    saving: creating || updating,
  });

  if (!ws) return null;

  const toggleEvent = (ev: string) => {
    setSelectedEvents((prev) =>
      prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev],
    );
  };

  const openCreateForm = () => {
    if (formOpen && !editingUuid) {
      closeForm();
      return;
    }
    setEditingUuid(null);
    setName("");
    setUrl("");
    setDescription("");
    setSelectedEvents(["recap.approved", "shelf.oos_detected"]);
    setFormOpen(true);
  };

  const openEditForm = (ep: (typeof ws.endpoints)[number]) => {
    setEditingUuid(ep.uuid);
    setName(ep.name);
    setUrl(ep.url);
    setDescription(ep.description || "");
    setSelectedEvents([...ep.events]);
    setFormOpen(true);
    setNotice(null);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (editingUuid) {
      commitUpdate({
        variables: {
          endpointUuid: editingUuid,
          name: name.trim(),
          url: url.trim(),
          events: selectedEvents,
          description: description.trim(),
          tenantId,
        },
        onCompleted: (res) => {
          const out = res.updateWebhookEndpoint;
          if (out.ok) {
            closeForm();
            setNotice({ ok: true, text: "Webhook endpoint updated." });
            setFetchKey((k) => k + 1);
          } else {
            setNotice({ ok: false, text: out.error || "Could not update webhook." });
          }
        },
        onError: (err) => setNotice({ ok: false, text: err.message }),
      });
      return;
    }

    commitCreate({
      variables: {
        name: name.trim(),
        url: url.trim(),
        events: selectedEvents,
        description: description.trim(),
        tenantId,
      },
      onCompleted: (res) => {
        const out = res.createWebhookEndpoint;
        if (out.ok) {
          setRevealedSecret(out.signingSecret ?? null);
          closeForm();
          setNotice({
            ok: true,
            text: "Webhook endpoint created. Copy your signing secret below — it is shown once.",
          });
          setFetchKey((k) => k + 1);
        } else {
          setNotice({ ok: false, text: out.error || "Could not create webhook." });
        }
      },
      onError: (err) => setNotice({ ok: false, text: err.message }),
    });
  };

  const handleToggleActive = (epUuid: string, current: boolean) => {
    commitUpdate({
      variables: { endpointUuid: epUuid, isActive: !current, tenantId },
      onCompleted: (res) => {
        if (res.updateWebhookEndpoint.ok) {
          setNotice({
            ok: true,
            text: !current
              ? "Webhook resumed and failure counter reset."
              : "Webhook paused.",
          });
          setFetchKey((k) => k + 1);
        } else {
          setNotice({
            ok: false,
            text: res.updateWebhookEndpoint.error || "Could not update webhook.",
          });
        }
      },
    });
  };

  const executeRotate = (epUuid: string, epName: string) => {
    commitRotate({
      variables: { endpointUuid: epUuid, tenantId },
      onCompleted: (res) => {
        setConfirmAction(null);
        const out = res.rotateWebhookSecret;
        if (out.ok) {
          setRevealedSecret(out.signingSecret ?? null);
          setNotice({
            ok: true,
            text: `Rotated signing secret for “${epName}”. Copy the new secret now.`,
          });
          setFetchKey((k) => k + 1);
        } else {
          setNotice({ ok: false, text: out.error || "Could not rotate secret." });
        }
      },
      onError: (err) => {
        setConfirmAction(null);
        setNotice({ ok: false, text: err.message });
      },
    });
  };

  const handleTest = (epUuid: string, epName: string) => {
    setNotice(null);
    commitTest({
      variables: { endpointUuid: epUuid, tenantId },
      onCompleted: (res) => {
        const out = res.sendTestWebhook;
        setExpandedUuid(epUuid);
        setFetchKey((k) => k + 1);
        if (out.ok) {
          setNotice({
            ok: true,
            text: `Test event delivered to “${epName}” (HTTP ${out.httpStatus ?? 200} · ${out.durationMs ?? 0}ms).`,
          });
        } else {
          setNotice({
            ok: false,
            text: `Test delivery to “${epName}” failed: ${out.error || `HTTP ${out.httpStatus ?? "error"}`}`,
          });
        }
      },
      onError: (err) => setNotice({ ok: false, text: err.message }),
    });
  };

  const handleReplay = (deliveryUuid: string, eventType: string) => {
    setNotice(null);
    setReplayingUuid(deliveryUuid);
    commitReplay({
      variables: { deliveryUuid, tenantId },
      onCompleted: (res) => {
        setReplayingUuid(null);
        const out = res.replayWebhookDelivery;
        setFetchKey((k) => k + 1);
        if (out.ok) {
          setNotice({
            ok: true,
            text: `Replayed ${eventType} (HTTP ${out.httpStatus ?? 200} · ${out.durationMs ?? 0}ms).`,
          });
        } else {
          setNotice({
            ok: false,
            text: `Replay of ${eventType} failed: ${out.error || `HTTP ${out.httpStatus ?? "error"}`}`,
          });
        }
      },
      onError: (err) => {
        setReplayingUuid(null);
        setNotice({ ok: false, text: err.message });
      },
    });
  };

  const executeDelete = (epUuid: string, epName: string) => {
    commitDelete({
      variables: { endpointUuid: epUuid, tenantId },
      onCompleted: (res) => {
        setConfirmAction(null);
        if (res.deleteWebhookEndpoint.ok) {
          if (editingUuid === epUuid) closeForm();
          setNotice({ ok: true, text: `Deleted webhook “${epName}”.` });
          setFetchKey((k) => k + 1);
        } else {
          setNotice({
            ok: false,
            text: res.deleteWebhookEndpoint.error || "Could not delete webhook.",
          });
        }
      },
      onError: (err) => {
        setConfirmAction(null);
        setNotice({ ok: false, text: err.message });
      },
    });
  };

  return (
    <section
      id="webhooks"
      aria-label="Outbound Webhooks"
      className="spark-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2">
            <Webhook size={17} style={META} />
            <h2 className="display text-lg font-bold">
              Outbound Webhooks · {ws.tenantName}
            </h2>
          </div>
          <p className="text-xs mt-1" style={META}>
            Push real-time HMAC-SHA256 signed events ({ws.supportedEvents.length} event
            types including <code>recap.approved</code>, <code>request.created</code>,{" "}
            <code>shelf.oos_detected</code>, <code>invoice.sent</code>, and{" "}
            <code>pos.import_completed</code>) with automatic exponential retries and
            auto-pause protection into HubSpot, Klaviyo, Airtable, Zapier, Slack, or MS Teams.
            Slack &amp; Teams webhook URLs automatically receive rich native Block Kit / Adaptive Cards.
            Never includes BA pay or internal staff notes.
          </p>
        </div>
        {ws.canManage ? (
          <button
            type="button"
            onClick={openCreateForm}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={
              formOpen && !editingUuid
                ? FIELD
                : {
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }
            }
          >
            <Plus size={14} />
            {formOpen && !editingUuid ? "Cancel" : "Add Webhook Endpoint"}
          </button>
        ) : null}
      </div>

      {revealedSecret && (
        <div
          className="rounded-xl p-4 space-y-2"
          style={{
            background: "var(--spark-ok-bg)",
            color: "var(--spark-ok-ink)",
            border: "1px solid var(--spark-ok-border)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold inline-flex items-center gap-1.5">
              <ShieldCheck size={14} />
              One-time HMAC signing secret (save this now)
            </span>
            <button
              type="button"
              onClick={() => setRevealedSecret(null)}
              className="text-xs underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <div className="flex items-center gap-2">
            <code
              className="flex-1 min-w-0 truncate px-3 py-1.5 rounded-lg text-xs mono"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text)",
                ...BORDER,
              }}
            >
              {revealedSecret}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(revealedSecret).then(() => {
                  setCopiedSecret(true);
                  window.setTimeout(() => setCopiedSecret(false), 1600);
                });
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                background: "var(--spark-text)",
                color: "var(--spark-surface)",
              }}
            >
              <Copy size={12} />
              {copiedSecret ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div
          className="px-3 py-2 rounded-lg text-xs font-medium"
          style={
            notice.ok
              ? {
                  background: "var(--spark-ok-bg)",
                  color: "var(--spark-ok-ink)",
                  border: "1px solid var(--spark-ok-border)",
                }
              : {
                  background: "rgba(239, 90, 42, 0.12)",
                  color: "var(--spark-flag-ink)",
                  border: "1px solid rgba(239, 90, 42, 0.35)",
                }
          }
        >
          {notice.text}
        </div>
      )}

      {formOpen && ws.canManage && (
        <form
          onSubmit={handleSubmitForm}
          className="rounded-xl p-4 space-y-3 text-xs"
          style={{ background: "var(--spark-surface-2)", ...BORDER }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-sm">
              {editingUuid ? "Edit webhook endpoint" : "New webhook endpoint"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium" style={META}>
                Endpoint name *
              </span>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Zapier — Slack OOS & Recap Alerts"
                className="w-full px-3 py-2 rounded-lg text-xs"
                style={FIELD}
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium" style={META}>
                HTTPS destination URL *
              </span>
              <input
                required
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/… or https://hooks.zapier.com/…"
                className="w-full px-3 py-2 rounded-lg text-xs"
                style={FIELD}
              />
              {(() => {
                const badge = webhookFormatBadgeLabel(detectWebhookWireFormat(url));
                if (!badge) return null;
                return (
                  <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold" style={{ color: "var(--spark-ok-ink)" }}>
                    Auto-detected: {badge} — Spark formats rich native cards automatically.
                  </span>
                );
              })()}
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium" style={META}>
              Notes (optional)
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Syncs approved recaps into HubSpot retail deal notes"
              className="w-full px-3 py-2 rounded-lg text-xs"
              style={FIELD}
            />
          </label>

          <div className="space-y-1.5">
            <span className="font-medium block" style={META}>
              Subscribed events ({selectedEvents.length} selected) *
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ws.supportedEvents.map((ev) => {
                const checked = selectedEvents.includes(ev.event);
                return (
                  <label
                    key={ev.event}
                    className="flex items-start gap-2 rounded-lg p-2.5 cursor-pointer"
                    style={FIELD}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEvent(ev.event)}
                      className="mt-0.5"
                      style={{ accentColor: "var(--spark-lime)" }}
                    />
                    <span className="min-w-0">
                      <code className="block text-[11px] font-bold">{ev.event}</code>
                      <span className="block text-[11px] mt-0.5" style={META}>
                        {ev.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={FIELD}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || updating || selectedEvents.length === 0}
              className="px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              {editingUuid
                ? updating
                  ? "Saving…"
                  : "Save changes"
                : creating
                  ? "Creating…"
                  : "Create endpoint"}
            </button>
          </div>
        </form>
      )}

      {ws.endpoints.length === 0 ? (
        <div
          className="rounded-xl p-4 text-xs space-y-1"
          style={{ background: "var(--spark-surface-2)", ...BORDER }}
        >
          <p className="font-semibold">No outbound webhooks configured yet.</p>
          <p style={META}>
            Connect Zapier, HubSpot, Klaviyo, or Airtable to trigger automations when recaps
            are approved, new demo requests arrive, POS imports finish, or shelf OOS gaps are flagged.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--spark-border)]">
          {ws.endpoints.map((ep) => {
            const isExpanded = expandedUuid === ep.uuid;
            const menuOpen = openMenuUuid === ep.uuid;
            const autoPaused = !ep.isActive && ep.consecutiveFailures >= 10;
            const wireBadge = webhookFormatBadgeLabel(detectWebhookWireFormat(ep.url));
            return (
              <div key={ep.uuid} className="py-4 first:pt-1 last:pb-1 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{ep.name}</span>
                      {wireBadge ? (
                        <span className="chip chip-sm chip-sky">{wireBadge}</span>
                      ) : null}
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={
                          ep.isActive
                            ? {
                                background: "var(--spark-ok-bg)",
                                color: "var(--spark-ok-ink)",
                                border: "1px solid var(--spark-ok-border)",
                              }
                            : {
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text-meta)",
                                ...BORDER,
                              }
                        }
                      >
                        {ep.isActive ? "Active" : "Paused"}
                      </span>
                      {autoPaused ? (
                        <span className="chip chip-sm chip-orange inline-flex items-center gap-1">
                          <AlertTriangle size={10} />
                          Auto-paused after {ep.consecutiveFailures} failures
                        </span>
                      ) : ep.consecutiveFailures > 0 ? (
                        <span className="chip chip-sm chip-orange inline-flex items-center gap-1">
                          <AlertTriangle size={10} />
                          {ep.consecutiveFailures} consecutive failure
                          {ep.consecutiveFailures === 1 ? "" : "s"}
                        </span>
                      ) : null}
                      {ep.lastStatusCode != null ? (
                        <span className="mono text-[11px] tab-num" style={META}>
                          Last HTTP {ep.lastStatusCode}
                        </span>
                      ) : null}
                      {ep.lastDeliveryAt ? (
                        <span className="mono text-[11px] tab-num" style={META}>
                          · {ep.lastDeliveryAt.slice(0, 16).replace("T", " ")} UTC
                        </span>
                      ) : null}
                    </div>
                    <code className="block text-[11px] truncate" style={META}>
                      {ep.url}
                    </code>
                    {ep.description ? (
                      <p className="text-xs m-0" style={META}>
                        {ep.description}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {ep.events.map((ev) => (
                        <span
                          key={ev}
                          className="mono px-2 py-0.5 rounded-md text-[10.5px] font-medium"
                          style={{ background: "var(--spark-surface-2)", ...BORDER }}
                        >
                          {ev}
                        </span>
                      ))}
                      <span className="mono text-[11px] ml-1" style={META}>
                        Secret: {ep.signingSecretPreview}
                      </span>
                    </div>
                  </div>

                  {ws.canManage ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={testing}
                        onClick={() => handleTest(ep.uuid, ep.name)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 spark-row-hover"
                        style={FIELD}
                      >
                        <Send size={11.5} />
                        Test
                      </button>
                      <div
                        className="relative"
                        ref={menuOpen ? openMenuRef : undefined}
                      >
                        <button
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          aria-label={`More actions for ${ep.name}`}
                          onClick={() =>
                            setOpenMenuUuid(menuOpen ? null : ep.uuid)
                          }
                          className="p-1.5 rounded-lg cursor-pointer spark-row-hover"
                          style={FIELD}
                        >
                          <MoreHorizontal size={14} aria-hidden="true" />
                        </button>
                        {menuOpen ? (
                          <div
                            role="menu"
                            aria-label={`Actions for ${ep.name}`}
                            className="spark-popover absolute right-0 top-full mt-1.5 z-30 min-w-[168px] rounded-xl p-1 space-y-0.5"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border-strong, var(--spark-border))",
                            }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              disabled={updating}
                              onClick={() => {
                                setOpenMenuUuid(null);
                                openEditForm(ep);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left cursor-pointer spark-row-hover disabled:opacity-50"
                              style={{ color: "var(--spark-text)" }}
                            >
                              <Pencil size={12} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={updating}
                              onClick={() => {
                                setOpenMenuUuid(null);
                                handleToggleActive(ep.uuid, ep.isActive);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left cursor-pointer spark-row-hover disabled:opacity-50"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {ep.isActive ? (
                                <Pause size={12} aria-hidden="true" />
                              ) : (
                                <Play size={12} aria-hidden="true" />
                              )}
                              <span>{ep.isActive ? "Pause" : "Resume"}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={rotating}
                              onClick={() => {
                                setOpenMenuUuid(null);
                                setConfirmAction({
                                  kind: "rotate",
                                  epUuid: ep.uuid,
                                  epName: ep.name,
                                });
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left cursor-pointer spark-row-hover disabled:opacity-50"
                              style={{ color: "var(--spark-text)" }}
                            >
                              <KeyRound size={12} aria-hidden="true" />
                              <span>Rotate secret</span>
                            </button>
                            <div
                              className="my-1"
                              style={{ borderTop: "1px solid var(--spark-border)" }}
                            />
                            <button
                              type="button"
                              role="menuitem"
                              disabled={deleting}
                              onClick={() => {
                                setOpenMenuUuid(null);
                                setConfirmAction({
                                  kind: "delete",
                                  epUuid: ep.uuid,
                                  epName: ep.name,
                                });
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left cursor-pointer spark-row-hover disabled:opacity-50"
                              style={{ color: "var(--spark-flag-ink)" }}
                            >
                              <Trash2 size={12} aria-hidden="true" />
                              <span>Delete endpoint</span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedUuid(isExpanded ? null : ep.uuid)}
                    className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                    style={META}
                  >
                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    Recent deliveries ({ep.recentDeliveries.length})
                  </button>

                  {isExpanded && (
                    <div className="mt-2 divide-y divide-[var(--spark-border)] rounded-lg overflow-hidden" style={{ background: "var(--spark-surface-2)", ...BORDER }}>
                      {ep.recentDeliveries.length === 0 ? (
                        <p className="text-xs px-3 py-2.5 m-0" style={META}>
                          No deliveries yet — click Test above to send a signed ping.
                        </p>
                      ) : (
                        ep.recentDeliveries.map((d) => {
                          const isInspecting = inspectedDeliveryUuid === d.uuid;
                          const isReplayingThis = replaying && replayingUuid === d.uuid;
                          return (
                            <div
                              key={d.uuid}
                              className="px-3 py-2 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                  {d.status === "delivered" ? (
                                    <CheckCircle2
                                      size={13}
                                      style={{ color: "var(--spark-ok-ink)" }}
                                    />
                                  ) : (
                                    <XCircle
                                      size={13}
                                      style={{ color: "var(--spark-flag-ink)" }}
                                    />
                                  )}
                                  <code className="text-[11px] font-semibold">
                                    {d.eventType}
                                  </code>
                                  <span className="mono text-[11px] tab-num" style={META}>
                                    {d.httpStatus != null
                                      ? `HTTP ${d.httpStatus}`
                                      : "Network error"}
                                    {d.durationMs != null ? ` · ${d.durationMs}ms` : ""}
                                  </span>
                                  {d.errorMessage ? (
                                    <span
                                      className="text-[11px] truncate max-w-xs"
                                      style={{ color: "var(--spark-flag-ink)" }}
                                    >
                                      {d.errorMessage}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="mono text-[10px] tab-num" style={META}>
                                    {d.createdAt.slice(0, 19).replace("T", " ")} UTC
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectedDeliveryUuid(isInspecting ? null : d.uuid)
                                    }
                                    className="px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    style={FIELD}
                                  >
                                    <Code2 size={11} />
                                    {isInspecting ? "Hide" : "Inspect"}
                                  </button>
                                  {ws.canManage ? (
                                    <button
                                      type="button"
                                      disabled={replaying}
                                      onClick={() => handleReplay(d.uuid, d.eventType)}
                                      className="px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      style={FIELD}
                                      title="Re-send this exact signed webhook delivery"
                                    >
                                      <RotateCcw size={11} />
                                      {isReplayingThis ? "Replaying…" : "Replay"}
                                    </button>
                                  ) : null}
                                </div>
                              </div>

                              {isInspecting && (
                                <div
                                  className="rounded-lg p-3 space-y-2 text-[11px]"
                                  style={{
                                    background: "var(--spark-surface)",
                                    ...BORDER,
                                  }}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="mono text-[10px]" style={META}>
                                      Delivery ID: {d.eventId}
                                    </span>
                                    {d.payloadJson ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void navigator.clipboard?.writeText(
                                            formatJsonPretty(d.payloadJson),
                                          )
                                        }
                                        className="px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        style={FIELD}
                                      >
                                        <Copy size={10} />
                                        Copy JSON
                                      </button>
                                    ) : null}
                                  </div>
                                  {d.responseExcerpt ? (
                                    <div>
                                      <p className="label-mini mb-1">RESPONSE EXCERPT</p>
                                      <pre
                                        className="mono text-[10px] whitespace-pre-wrap break-all rounded p-2 max-h-32 overflow-y-auto m-0"
                                        style={{
                                          background: "var(--spark-surface-2)",
                                          ...BORDER,
                                        }}
                                      >
                                        {d.responseExcerpt}
                                      </pre>
                                    </div>
                                  ) : null}
                                  {d.payloadJson ? (
                                    <div>
                                      <p className="label-mini mb-1">SIGNED PAYLOAD</p>
                                      <pre
                                        className="mono text-[10px] whitespace-pre-wrap break-all rounded p-2 max-h-48 overflow-y-auto m-0"
                                        style={{
                                          background: "var(--spark-surface-2)",
                                          ...BORDER,
                                        }}
                                      >
                                        {formatJsonPretty(d.payloadJson)}
                                      </pre>
                                    </div>
                                  ) : (
                                    <p className="text-[11px] m-0" style={META}>
                                      No stored payload snapshot for this historical delivery.
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <details className="text-xs" style={META}>
        <summary className="cursor-pointer font-semibold">
          Signature verification header format (<code>X-Spark-Signature</code>)
        </summary>
        <p className="mt-1.5 leading-relaxed">
          Every POST includes <code>X-Spark-Event</code>, <code>X-Spark-Delivery</code>,{" "}
          <code>X-Spark-Timestamp</code>, and{" "}
          <code>X-Spark-Signature: t=&lt;ts&gt;,v1=&lt;hex&gt;</code> computed as{" "}
          <code>HMAC-SHA256(signing_secret, &quot;&lt;ts&gt;.&lt;raw_body&gt;&quot;)</code>.
          Failed deliveries retry automatically on a 30s → 2m → 10m backoff schedule and
          auto-pause after 10 consecutive failures.
        </p>
      </details>

      {confirmAction?.kind === "delete" && (
        <SparkConfirm
          title={`Delete “${confirmAction.epName}”?`}
          kicker="Delete webhook"
          tone="danger"
          confirmLabel="Delete endpoint"
          busy={deleting}
          body="Spark will immediately stop sending events to this URL and remove its delivery history."
          onConfirm={() => executeDelete(confirmAction.epUuid, confirmAction.epName)}
          onCancel={() => {
            if (!deleting) setConfirmAction(null);
          }}
        />
      )}

      {confirmAction?.kind === "rotate" && (
        <SparkConfirm
          title={`Rotate signing secret for “${confirmAction.epName}”?`}
          kicker="Rotate secret"
          confirmLabel="Rotate secret"
          busy={rotating}
          body="The current signing secret will stop working immediately. Update your webhook receiver with the new secret once revealed."
          onConfirm={() => executeRotate(confirmAction.epUuid, confirmAction.epName)}
          onCancel={() => {
            if (!rotating) setConfirmAction(null);
          }}
        />
      )}
    </section>
  );
};

export const WebhooksPanel: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  if (!tenantId) return null;
  return (
    <Suspense
      fallback={
        <div
          aria-busy="true"
          aria-label="Loading outbound webhooks"
          className="spark-card p-5 space-y-3"
        >
          <div className="skeleton-block h-5 w-48 rounded" />
          <div className="skeleton-block h-3.5 w-80 max-w-full rounded" />
          <div className="skeleton-block h-14 w-full rounded-lg" />
        </div>
      }
    >
      <WebhooksInner key={tenantId} tenantId={tenantId} />
    </Suspense>
  );
};

export default WebhooksPanel;
