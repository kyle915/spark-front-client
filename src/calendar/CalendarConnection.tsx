import { Suspense, useState } from "react";
import Layout from "@/layout/Layout";
import { useMutation, useLazyLoadQuery } from "react-relay/hooks";
import { ConnectGoogleCalendarMutation } from "@/api/mutations/ConnectGoogleCalendarMutation";
import { DisconnectGoogleCalendarMutation } from "@/api/mutations/DisconnectGoogleCalendarMutation";
import { GoogleCalendarConnectionStatusQuery } from "@/api/queries/GoogleCalendarConnectionStatusQuery";
import type { ConnectGoogleCalendarMutation as ConnectGoogleCalendarMutationType } from "@api/mutations/__generated__/ConnectGoogleCalendarMutation.graphql";
import type { DisconnectGoogleCalendarMutation as DisconnectGoogleCalendarMutationType } from "@api/mutations/__generated__/DisconnectGoogleCalendarMutation.graphql";
import type { GoogleCalendarConnectionStatusQuery as GoogleCalendarConnectionStatusQueryType } from "@api/queries/__generated__/GoogleCalendarConnectionStatusQuery.graphql";
import { useAlertStore } from "@store/alertStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkConfirm from "@/shared/SparkConfirm";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  Unlink,
} from "lucide-react";

const STATE_STORAGE_KEY = "google_calendar_oauth_state";

type CalendarConnectionInnerProps = {
  refreshKey: number;
  onRefresh: () => void;
};

const CalendarConnectionInner = ({
  refreshKey,
  onRefresh,
}: CalendarConnectionInnerProps) => {
  const [commitConnect, isConnecting] =
    useMutation<ConnectGoogleCalendarMutationType>(
      ConnectGoogleCalendarMutation,
    );
  const [commitDisconnect, isDisconnecting] =
    useMutation<DisconnectGoogleCalendarMutationType>(
      DisconnectGoogleCalendarMutation,
    );
  const { showAlert } = useAlertStore();
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  const statusData = useLazyLoadQuery<GoogleCalendarConnectionStatusQueryType>(
    GoogleCalendarConnectionStatusQuery,
    {},
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );

  const connectionStatus = statusData.googleCalendarConnectionStatus;

  const handleConnect = () => {
    commitConnect({
      variables: {
        input: {},
      },
      onCompleted: (response) => {
        const result = response.connectGoogleCalendar;
        if (result?.success && result?.authorizationUrl && result?.state) {
          sessionStorage.setItem(STATE_STORAGE_KEY, result.state);
          window.location.href = result.authorizationUrl;
        } else {
          showAlert(
            result?.message || "Failed to initiate Google Calendar connection",
            "error",
          );
          onRefresh();
        }
      },
      onError: (error) => {
        showAlert(
          `Error connecting to Google Calendar: ${error.message}`,
          "error",
        );
        onRefresh();
      },
    });
  };

  const handleDisconnect = () => {
    commitDisconnect({
      variables: {
        input: {},
      },
      onCompleted: (response) => {
        setConfirmDisconnectOpen(false);
        const result = response.disconnectGoogleCalendar;
        if (result?.success) {
          showAlert(
            result.message || "Google Calendar disconnected successfully",
            "success",
          );
          onRefresh();
        } else {
          showAlert(
            result?.message || "Failed to disconnect Google Calendar",
            "error",
          );
          onRefresh();
        }
      },
      onError: (error) => {
        setConfirmDisconnectOpen(false);
        showAlert(
          `Error disconnecting Google Calendar: ${error.message}`,
          "error",
        );
        onRefresh();
      },
    });
  };

  const isLoading = isConnecting || isDisconnecting;
  const isConnected = connectionStatus.isConnected;
  const isActive = connectionStatus.isActive;

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return null;
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateString;
    }
  };

  return (
    <div className="spark-page spark-fade-in spark-scale max-w-3xl space-y-5">
      <SparkPageHeader
        title="Google Calendar integration"
        support="Sync Spark activations automatically with your Google Calendar."
        action={
          <SparkGhostButton
            onClick={onRefresh}
            disabled={isLoading}
            className="!py-2 !px-3 !text-xs"
          >
            <RefreshCw size={13.5} strokeWidth={1.85} aria-hidden="true" />
            <span>Refresh status</span>
          </SparkGhostButton>
        }
      />

      <section className="spark-card bg-spark-surface border border-spark-border overflow-hidden">
        {/* Connection status row */}
        <div className="px-6 py-5 border-b border-spark-border flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-spark-surface-2 border border-spark-border grid place-items-center shrink-0 text-spark-text">
              <Calendar size={18} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-spark-text m-0">
                Connection status
              </p>
              <p className="text-xs text-spark-secondary m-0 mt-0.5">
                OAuth authorization and calendar sync health
              </p>
            </div>
          </div>

          {isConnected && isActive ? (
            <span className="chip chip-lime inline-flex items-center gap-1.5">
              <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
              <span>Connected</span>
            </span>
          ) : isConnected && !isActive ? (
            <span className="chip chip-orange inline-flex items-center gap-1.5">
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
              <span>Action required</span>
            </span>
          ) : (
            <span className="chip chip-muted">Not connected</span>
          )}
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {isConnected && !isActive ? (
            <div
              role="alert"
              className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 border"
              style={{
                background: "var(--spark-warn-bg, rgba(239, 90, 42, 0.08))",
                borderColor:
                  "var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
              }}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle
                  size={16}
                  strokeWidth={1.9}
                  className="shrink-0 mt-0.5"
                  style={{ color: "var(--spark-orange)" }}
                  aria-hidden="true"
                />
                <p className="text-sm text-spark-text m-0 leading-relaxed">
                  Google Calendar stopped syncing. Reconnect to pick up where it
                  left off — your calendar settings stay intact.
                </p>
              </div>
              <SparkPrimaryButton
                onClick={handleConnect}
                disabled={isLoading}
                className="!py-2 !px-3.5 !text-xs shrink-0"
              >
                {isConnecting ? (
                  <>
                    <Loader2
                      size={13.5}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                    <span>Opening Google…</span>
                  </>
                ) : (
                  <span>Reconnect now</span>
                )}
              </SparkPrimaryButton>
            </div>
          ) : null}

          {!isConnected ? (
            <div
              role="status"
              className="rounded-xl p-4 flex items-start gap-2.5 bg-spark-surface-2 border border-spark-border text-spark-text"
            >
              <Info
                size={16}
                strokeWidth={1.85}
                className="shrink-0 mt-0.5 text-spark-secondary"
                aria-hidden="true"
              />
              <p className="text-sm text-spark-secondary m-0 leading-relaxed">
                Connect your Google Calendar to automatically sync events
                created in Spark.
              </p>
            </div>
          ) : null}

          {isConnected &&
          (connectionStatus.calendarId || connectionStatus.connectedAt) ? (
            <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {connectionStatus.calendarId ? (
                <div className="rounded-xl p-3.5 bg-spark-surface-2 border border-spark-border space-y-1">
                  <dt className="font-medium text-spark-secondary">
                    Calendar ID
                  </dt>
                  <dd className="m-0 text-sm font-medium text-spark-text break-all">
                    {connectionStatus.calendarId}
                  </dd>
                </div>
              ) : null}

              {connectionStatus.connectedAt ? (
                <div className="rounded-xl p-3.5 bg-spark-surface-2 border border-spark-border space-y-1">
                  <dt className="font-medium text-spark-secondary">
                    Connected at
                  </dt>
                  <dd className="m-0 text-sm font-medium text-spark-text tab-num">
                    {formatDate(connectionStatus.connectedAt)}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-spark-border flex items-center justify-end gap-2">
          {isConnected ? (
            <SparkGhostButton
              onClick={() => setConfirmDisconnectOpen(true)}
              disabled={isLoading}
              className="!py-2 !px-3.5 !text-xs"
              style={{
                color: "var(--spark-orange)",
                borderColor: "rgba(239, 90, 42, 0.4)",
              }}
            >
              {isDisconnecting ? (
                <>
                  <Loader2
                    size={13.5}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>Disconnecting…</span>
                </>
              ) : (
                <>
                  <Unlink size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Disconnect</span>
                </>
              )}
            </SparkGhostButton>
          ) : (
            <SparkPrimaryButton
              onClick={handleConnect}
              disabled={isLoading}
              className="!py-2 !px-4 !text-xs"
            >
              {isConnecting ? (
                <>
                  <Loader2
                    size={13.5}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>Connecting…</span>
                </>
              ) : (
                <>
                  <Calendar size={14} strokeWidth={1.9} aria-hidden="true" />
                  <span>Connect Google Calendar</span>
                </>
              )}
            </SparkPrimaryButton>
          )}
        </div>
      </section>

      {confirmDisconnectOpen ? (
        <SparkConfirm
          title="Disconnect Google Calendar?"
          body="Future Spark activations will stop syncing to your Google Calendar until you reconnect."
          confirmLabel="Disconnect"
          tone="danger"
          kicker="Calendar sync"
          busy={isDisconnecting}
          onConfirm={handleDisconnect}
          onCancel={() => setConfirmDisconnectOpen(false)}
        />
      ) : null}
    </div>
  );
};

const CalendarConnection = () => {
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
  };

  return (
    <Layout>
      <Suspense
        fallback={
          <div className="spark-page max-w-3xl space-y-5" aria-busy="true">
            <div className="space-y-2">
              <div className="spark-skeleton skeleton-block h-7 w-64 rounded-lg" />
              <div className="spark-skeleton skeleton-block h-4 w-80 rounded-md" />
            </div>
            <div className="spark-card p-6 space-y-4">
              <div className="spark-skeleton skeleton-block h-12 w-full rounded-xl" />
              <div className="spark-skeleton skeleton-block h-16 w-full rounded-xl" />
            </div>
          </div>
        }
      >
        <CalendarConnectionInner
          refreshKey={refreshKey}
          onRefresh={handleRefresh}
        />
      </Suspense>
    </Layout>
  );
};

export default CalendarConnection;
