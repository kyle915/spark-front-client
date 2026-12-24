/**
 * Public clock in / clock out (`/clock/:token`). No login: the token is the link.
 *
 * Workers give name, email, market, and the address they're working at, then
 * Clock in. Each punch sends one GPS fix (or why there isn't one). The phone
 * remembers the open punch so Clock out is a single tap; a phone that lost it
 * clocks out by email. Spark mirrors every punch to the link's Google Sheet.
 *
 * Dead-zone warehouse support: when a punch fails on connectivity or gateway
 * timeout, `offlinePunchQueue` holds the punch locally on-device with its
 * exact tap timestamp (`clientClockedInAt` / `clientClockedOutAt`) and
 * flushes automatically on reconnect.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { useParams } from "react-router";
import { apiOrigin } from "@/api/httpClient";
import { TenantLogo } from "@/layout/TenantLogo.tsx";
import PublicDeadLink from "@/public/PublicDeadLink";
import LocationPermissionModal, {
  type GrantedGpsCoords,
} from "@/shared/LocationPermissionModal";
import { inkOnAccent, safeButtonAccent } from "@/components/pages/checkin/checkinStyles";
import { SwipeToConfirm } from "@/motion/ConfirmGestures";
import {
  CLOCK_FETCH_TIMEOUT_MS,
  clearPendingPublicClockIn,
  clearPendingPublicClockOut,
  clearPublicClockLostPunch,
  clockRetryDelayMs,
  enqueuePublicClockIn,
  enqueuePublicClockOut,
  flushPendingPublicClockIn,
  flushPendingPublicClockOut,
  formatSavedClockTime,
  isOfflineClockFailure,
  newIdempotencyKey,
  offlineClockBanner,
  offlineClockOutBanner,
  provisionalClosedSession,
  provisionalSessionFromQueuedIn,
  readCachedPublicClockLink,
  readPendingPublicClockIn,
  readPendingPublicClockOut,
  readPublicClockLostPunch,
  restoreSessionAfterRejectedClockOut,
  timedFetchJson,
  writeCachedPublicClockLink,
  type LostPunch,
  type PendingPublicClockIn,
  type PendingPublicClockOut,
} from "@/shared/offlinePunchQueue";
import {
  captureGps,
  clearSavedProfile,
  deviceTimezone,
  EMPTY_PROFILE,
  formatDuration,
  gpsNote,
  loadDevice,
  saveProfile,
  saveSessionToken,
} from "./clockDevice";
import type { ClockProfile, GpsReading, GpsStatus } from "./clockDevice";

const IGNITE_HOME = "https://igniteproductions.co";
const FALLBACK_ACCENT = "#C4D82E";
const ORANGE = "#ab3a0c";

export type Brand = {
  name: string;
  primaryColor: string | null;
  image: string | null;
  logoUrl: string | null;
  requestUrlName: string | null;
};

export type Session = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  market: string;
  address: string;
  timezone: string;
  clockInAt: string;
  clockInGps: GpsStatus;
  clockOutAt: string | null;
  clockOutGps: GpsStatus | null;
  durationMinutes: number | null;
};

export type LinkPayload = {
  label: string;
  active: boolean;
  timezone: string;
  brand: Brand | null;
  session: Session | null;
};

export type View =
  | { kind: "loading" }
  | { kind: "missing"; message: string }
  | { kind: "form" }
  | { kind: "in"; session: Session }
  | { kind: "conflict"; session: Session }
  | { kind: "out"; session: Session }
  | { kind: "byEmail" };

function timeIn(iso: string, timezone: string): string {
  const d = new Date(iso);
  try {
    return d.toLocaleString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone,
      timeZoneName: "short",
    });
  } catch {
    return d.toLocaleString();
  }
}

function formatElapsedClock(startIso: string, nowMs: number): string {
  const start = new Date(startIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(nowMs)) return "00:00:00";
  const totalSeconds = Math.max(0, Math.floor((nowMs - start) / 1000));
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

async function postJson(
  url: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  return timedFetchJson<Record<string, unknown>>(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    CLOCK_FETCH_TIMEOUT_MS,
  );
}

function restoreOfflineView(
  token: string,
  cached: LinkPayload | null,
): { link: LinkPayload | null; view: View } | null {
  const pendingIn = readPendingPublicClockIn(token);
  const pendingOut = readPendingPublicClockOut(token);
  if (!cached && !pendingIn) return null;
  const fallbackTz = cached?.timezone || deviceTimezone() || "America/New_York";
  if (pendingIn) {
    const open = provisionalSessionFromQueuedIn(pendingIn, fallbackTz);
    if (pendingOut) {
      return {
        link: cached,
        view: { kind: "out", session: provisionalClosedSession(open, pendingOut) },
      };
    }
    return { link: cached, view: { kind: "in", session: open } };
  }
  if (cached?.session && !cached.session.clockOutAt) {
    if (pendingOut) {
      return {
        link: cached,
        view: { kind: "out", session: provisionalClosedSession(cached.session, pendingOut) },
      };
    }
    return { link: cached, view: { kind: "in", session: cached.session } };
  }
  if (cached) {
    return { link: cached, view: { kind: "form" } };
  }
  return null;
}

export default function PublicClock() {
  const { token = "" } = useParams();
  const base = `${apiOrigin()}/api/public/clock/${encodeURIComponent(token)}`;
  const [link, setLink] = useState<LinkPayload | null>(null);
  const [view, setView] = useState<View>({ kind: "loading" });
  const [profile, setProfile] = useState<ClockProfile>(() => loadDevice(token).profile);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastGps, setLastGps] = useState<GpsStatus | null>(null);
  const [queuedIn, setQueuedIn] = useState<PendingPublicClockIn | null>(() =>
    readPendingPublicClockIn(token),
  );
  const [queuedOut, setQueuedOut] = useState<PendingPublicClockOut | null>(() =>
    readPendingPublicClockOut(token),
  );
  const [lostPunch, setLostPunch] = useState<LostPunch | null>(() =>
    readPublicClockLostPunch(token),
  );
  const [flushingNow, setFlushingNow] = useState(false);
  const [showLocationGuide, setShowLocationGuide] = useState(false);
  const [precheckBlocked, setPrecheckBlocked] = useState(false);
  const [attachingGps, setAttachingGps] = useState(false);
  const [gpsAttachedMsg, setGpsAttachedMsg] = useState<string | null>(null);
  // Bumped whenever a punch or queue flush updates session state so a slower
  // initial GET never clobbers a newly minted sessionToken or active view.
  const sessionEpochRef = useRef(0);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) {
      return;
    }
    let cancelled = false;
    let permStatus: PermissionStatus | null = null;
    const syncState = () => {
      if (!cancelled && permStatus) {
        setPrecheckBlocked(permStatus.state === "denied");
      }
    };
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((res) => {
        if (cancelled) return;
        permStatus = res;
        syncState();
        res.onchange = syncState;
      })
      .catch(() => {
        /* Permissions API unsupported on some browsers */
      });
    return () => {
      cancelled = true;
      if (permStatus) permStatus.onchange = null;
    };
  }, []);

  useEffect(() => {
    setQueuedIn(readPendingPublicClockIn(token));
    setQueuedOut(readPendingPublicClockOut(token));
    setLostPunch(readPublicClockLostPunch(token));
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    const epochAtStart = sessionEpochRef.current;
    const { sessionToken } = loadDevice(token);
    timedFetchJson<Partial<LinkPayload> & { message?: string }>(
      base,
      { headers: sessionToken ? { "X-Clock-Session": sessionToken } : {} },
      CLOCK_FETCH_TIMEOUT_MS,
    )
      .then(({ ok, status, data }) => {
        if (cancelled) return;
        const staleForSession = sessionEpochRef.current !== epochAtStart;
        if (!ok) {
          if (staleForSession) return;
          if (isOfflineClockFailure({ status })) {
            const restored = restoreOfflineView(
              token,
              readCachedPublicClockLink<LinkPayload>(token),
            );
            if (restored) {
              setLink(restored.link);
              setView(restored.view);
              return;
            }
          }
          setView({
            kind: "missing",
            message: data.message || "This clock link isn't working right now.",
          });
          return;
        }
        const payload = data as LinkPayload;
        if (staleForSession) {
          // A concurrent queue flush or manual punch already established the
          // fresher session state — update brand/link chrome only.
          setLink((prev) => {
            const merged = { ...payload, session: prev?.session ?? payload.session };
            writeCachedPublicClockLink(token, merged);
            return merged;
          });
          if (!payload.active) {
            setView({
              kind: "missing",
              message:
                "This clock link is turned off. Check with your manager for the current one.",
            });
          }
          return;
        }
        setLink(payload);
        writeCachedPublicClockLink(token, payload);
        if (!payload.active) {
          setView({
            kind: "missing",
            message:
              "This clock link is turned off. Check with your manager for the current one.",
          });
          return;
        }
        const pendingIn = readPendingPublicClockIn(token);
        const pendingOut = readPendingPublicClockOut(token);
        if (payload.session && !payload.session.clockOutAt) {
          if (pendingOut) {
            setView({
              kind: "out",
              session: provisionalClosedSession(payload.session, pendingOut),
            });
          } else {
            setView({ kind: "in", session: payload.session });
          }
        } else if (pendingIn) {
          const open = provisionalSessionFromQueuedIn(pendingIn, payload.timezone);
          setView(
            pendingOut
              ? { kind: "out", session: provisionalClosedSession(open, pendingOut) }
              : { kind: "in", session: open },
          );
        } else {
          if (sessionToken && !pendingOut) saveSessionToken(token, null);
          setView({ kind: "form" });
        }
      })
      .catch(() => {
        if (cancelled || sessionEpochRef.current !== epochAtStart) return;
        const restored = restoreOfflineView(
          token,
          readCachedPublicClockLink<LinkPayload>(token),
        );
        if (restored) {
          setLink(restored.link);
          setView(restored.view);
          return;
        }
        setView({
          kind: "missing",
          message: "Couldn't reach Spark. Check your signal and reload.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [base, token]);

  const flushQueues = useCallback(async () => {
    if (!token) return;
    let mintedToken = loadDevice(token).sessionToken;

    if (readPendingPublicClockIn(token)) {
      const inResult = await flushPendingPublicClockIn({
        token,
        postIn: async (body) => {
          const { ok, status, data } = await postJson(`${base}/in`, body);
          return {
            ok,
            status,
            sessionToken:
              typeof data.sessionToken === "string" ? data.sessionToken : null,
            session: (data.session as Session | undefined) ?? null,
            openSession: (data.openSession as Session | undefined) ?? null,
            alreadyIn: Boolean(data.alreadyIn),
          };
        },
        onSession: ({ sessionToken, session, conflictSession }) => {
          sessionEpochRef.current += 1;
          if (sessionToken) {
            mintedToken = sessionToken;
            saveSessionToken(token, sessionToken);
          }
          if (session) {
            setLink((prev) => {
              if (!prev) return prev;
              const updated = { ...prev, session };
              writeCachedPublicClockLink(token, updated);
              return updated;
            });
            if (!readPendingPublicClockOut(token)) {
              setView({ kind: "in", session });
            }
          } else if (conflictSession) {
            setView({ kind: "conflict", session: conflictSession });
          }
        },
      });
      setQueuedIn(readPendingPublicClockIn(token));
      setLostPunch(readPublicClockLostPunch(token));
      if (inResult === "rejected") {
        sessionEpochRef.current += 1;
        setView((prev) =>
          prev.kind === "in" && prev.session.id.startsWith("queued-")
            ? { kind: "form" }
            : prev,
        );
        return;
      }
      if (inResult === "retry") return;
    }

    if (readPendingPublicClockOut(token)) {
      const outResult = await flushPendingPublicClockOut({
        token,
        latestSessionToken: mintedToken,
        postOut: async (body) => {
          const { ok, status, data } = await postJson(`${base}/out`, body);
          return {
            ok,
            status,
            session: (data.session as Session | undefined) ?? null,
            alreadyOut: Boolean(data.alreadyOut),
          };
        },
        onClosed: (closedSession) => {
          sessionEpochRef.current += 1;
          saveSessionToken(token, null);
          setLink((prev) => {
            if (!prev) return prev;
            const updated = { ...prev, session: null };
            writeCachedPublicClockLink(token, updated);
            return updated;
          });
          if (closedSession) {
            setView({ kind: "out", session: closedSession });
          }
        },
      });
      setQueuedOut(readPendingPublicClockOut(token));
      setLostPunch(readPublicClockLostPunch(token));
      if (outResult === "rejected") {
        sessionEpochRef.current += 1;
        const hasDeviceToken = Boolean(loadDevice(token).sessionToken);
        setView((prev) =>
          prev.kind === "out"
            ? restoreSessionAfterRejectedClockOut(prev.session, hasDeviceToken)
            : prev,
        );
        return;
      }
    }
  }, [base, token]);

  useEffect(() => {
    if (!queuedIn && !queuedOut) return;
    const run = () => {
      void flushQueues();
    };
    const onOnline = () => run();
    const onVis = () => {
      if (document.visibilityState === "visible") run();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVis);
    run();

    let attempt = 0;
    let timer: number | undefined;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") run();
        attempt += 1;
        schedule();
      }, clockRetryDelayMs(attempt));
    };
    schedule();

    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVis);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [queuedIn, queuedOut, flushQueues]);

  const accent = safeButtonAccent(link?.brand?.primaryColor || FALLBACK_ACCENT);

  const captureClockInGps = useCallback((): Promise<GpsReading> => {
    const CLOCK_IN_GPS_CAP_MS = 4500;
    return new Promise((resolve) => {
      let settled = false;
      const done = (reading: GpsReading) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(reading);
      };
      const timer = window.setTimeout(() => {
        done({ gps: null, gpsStatus: "timeout" });
      }, CLOCK_IN_GPS_CAP_MS);
      void captureGps(undefined, CLOCK_IN_GPS_CAP_MS).then(done);
    });
  }, []);

  const clockIn = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError(null);
      setGpsAttachedMsg(null);
      saveProfile(token, profile);
      const tappedAt = new Date().toISOString();
      const idemKey = newIdempotencyKey();
      const tz = deviceTimezone();
      setBusy("Getting your location…");
      const reading = await captureClockInGps();
      if (reading.gpsStatus === "denied") {
        setShowLocationGuide(true);
      }
      setBusy("Clocking you in…");

      const queueOffline = () => {
        sessionEpochRef.current += 1;
        // Clear any leftover closed-shift out queue before starting a new offline shift
        clearPendingPublicClockOut(token);
        setQueuedOut(null);
        const queued = enqueuePublicClockIn({
          token,
          id: idemKey,
          profile,
          gps: reading.gps,
          gpsStatus: reading.gpsStatus,
          timezone: tz,
          clientClockedInAt: tappedAt,
        });
        setQueuedIn(queued);
        setLastGps(reading.gpsStatus);
        const provisional = provisionalSessionFromQueuedIn(
          queued,
          link?.timezone || tz || "America/New_York",
        );
        setView({ kind: "in", session: provisional });
      };

      try {
        const { status, data } = await postJson(`${base}/in`, {
          ...profile,
          ...reading,
          timezone: tz,
          clientClockedInAt: tappedAt,
          idempotencyKey: idemKey,
        });
        if (status === 201 || (status === 200 && data.alreadyIn)) {
          sessionEpochRef.current += 1;
          clearPendingPublicClockIn(token);
          setQueuedIn(null);
          saveSessionToken(token, String(data.sessionToken));
          const created = data.session as Session;
          setLink((prev) => {
            if (!prev) return prev;
            const updated = { ...prev, session: created };
            writeCachedPublicClockLink(token, updated);
            return updated;
          });
          setLastGps(reading.gpsStatus);
          setView({ kind: "in", session: created });
        } else if (status === 409 && data.openSession) {
          sessionEpochRef.current += 1;
          setView({ kind: "conflict", session: data.openSession as Session });
        } else if (isOfflineClockFailure({ status })) {
          queueOffline();
        } else {
          setError(String(data.message || "Couldn't clock you in. Try again."));
        }
      } catch (err) {
        if (isOfflineClockFailure({ error: err })) {
          queueOffline();
        } else {
          setError("Couldn't reach Spark. Check your signal and try again.");
        }
      } finally {
        setBusy(null);
      }
    },
    [base, captureClockInGps, link?.timezone, profile, token],
  );

  const clockOut = useCallback(
    async (opts: { email?: string }) => {
      setError(null);
      setGpsAttachedMsg(null);
      const tappedAt = new Date().toISOString();
      const idemKey = newIdempotencyKey();
      setBusy("Getting your location…");
      const reading = await captureGps();
      if (reading.gpsStatus === "denied") {
        setShowLocationGuide(true);
      }
      setBusy("Clocking you out…");

      // If clock-in is still queued on this phone, try flushing it first;
      // if still offline, queue clock-out right behind it.
      if (readPendingPublicClockIn(token)) {
        await flushQueues();
      }
      const { sessionToken } = loadDevice(token);
      const activeSession =
        view.kind === "in" || view.kind === "conflict" ? view.session : null;
      const fallbackEmail =
        opts.email || activeSession?.email || profile.email || undefined;

      const queueOfflineOut = () => {
        sessionEpochRef.current += 1;
        const queued = enqueuePublicClockOut({
          token,
          id: idemKey,
          sessionToken,
          email: fallbackEmail ?? null,
          gps: reading.gps,
          gpsStatus: reading.gpsStatus,
          clientClockedOutAt: tappedAt,
        });
        setQueuedOut(queued);
        setLastGps(reading.gpsStatus);
        const baseSession: Session =
          activeSession ??
          provisionalSessionFromQueuedIn(
            readPendingPublicClockIn(token) ?? {
              v: 1,
              id: "local",
              token,
              profile: {
                ...profile,
                email: fallbackEmail || profile.email,
              },
              gps: null,
              gpsStatus: "unavailable",
              timezone: deviceTimezone(),
              clientClockedInAt: tappedAt,
              queuedAt: Date.now(),
            },
            link?.timezone || "America/New_York",
          );
        setView({
          kind: "out",
          session: provisionalClosedSession(baseSession, queued),
        });
      };

      if (readPendingPublicClockIn(token)) {
        queueOfflineOut();
        setBusy(null);
        return;
      }

      const body = opts.email
        ? {
            email: opts.email,
            ...reading,
            clientClockedOutAt: tappedAt,
            idempotencyKey: idemKey,
          }
        : {
            sessionToken,
            ...(fallbackEmail ? { email: fallbackEmail } : {}),
            ...reading,
            clientClockedOutAt: tappedAt,
            idempotencyKey: idemKey,
          };

      try {
        const { status, data } = await postJson(`${base}/out`, body);
        if (status === 200 || (status === 409 && data.session)) {
          sessionEpochRef.current += 1;
          clearPendingPublicClockOut(token);
          setQueuedOut(null);
          saveSessionToken(token, null);
          setLink((prev) => {
            if (!prev) return prev;
            const updated = { ...prev, session: null };
            writeCachedPublicClockLink(token, updated);
            return updated;
          });
          setLastGps(status === 200 ? reading.gpsStatus : null);
          setView({ kind: "out", session: data.session as Session });
        } else if (isOfflineClockFailure({ status })) {
          queueOfflineOut();
        } else if (data.error === "no_session") {
          setView({ kind: "byEmail" });
          setError(String(data.message));
        } else {
          setError(String(data.message || "Couldn't clock you out. Try again."));
        }
      } catch (err) {
        if (isOfflineClockFailure({ error: err })) {
          queueOfflineOut();
        } else {
          setError("Couldn't reach Spark. Check your signal and try again.");
        }
      } finally {
        setBusy(null);
      }
    },
    [base, flushQueues, link?.timezone, profile, token, view],
  );

  const attachGpsToActiveShift = useCallback(
    async (prefetched?: GrantedGpsCoords) => {
      if (view.kind !== "in" || attachingGps) return;
      setAttachingGps(true);
      setError(null);
      setGpsAttachedMsg(null);
      try {
        const reading: GpsReading = prefetched
          ? {
              gps: {
                lat: prefetched.lat,
                lng: prefetched.lng,
                accuracy: prefetched.accuracy,
              },
              gpsStatus: "ok",
            }
          : await captureGps();

        if (reading.gpsStatus !== "ok" || !reading.gps) {
          setLastGps(reading.gpsStatus);
          if (reading.gpsStatus === "denied") {
            setPrecheckBlocked(true);
            setShowLocationGuide(true);
          } else {
            setError(
              gpsNote(reading.gpsStatus) ||
                "Couldn't read a GPS fix right now. Try again in a moment.",
            );
          }
          return;
        }

        const pendingIn = readPendingPublicClockIn(token);
        if (pendingIn) {
          clearPendingPublicClockIn(token);
          const updatedQueued = enqueuePublicClockIn({
            token,
            id: pendingIn.id,
            profile: pendingIn.profile,
            gps: reading.gps,
            gpsStatus: reading.gpsStatus,
            timezone: pendingIn.timezone,
            clientClockedInAt: pendingIn.clientClockedInAt,
            nowMs: pendingIn.queuedAt,
          });
          setQueuedIn(updatedQueued);
          setLastGps("ok");
          setPrecheckBlocked(false);
          setGpsAttachedMsg("Verified GPS attached to this shift.");
          setView({
            kind: "in",
            session: provisionalSessionFromQueuedIn(
              updatedQueued,
              link?.timezone || updatedQueued.timezone || "America/New_York",
            ),
          });
          return;
        }

        const { sessionToken } = loadDevice(token);
        const { status, data } = await postJson(`${base}/gps`, {
          ...(sessionToken ? { sessionToken } : {}),
          email: view.session.email,
          ...reading,
        });
        if (status === 200 && data.session) {
          const updated = data.session as Session;
          setLink((prev) => {
            if (!prev) return prev;
            const next = { ...prev, session: updated };
            writeCachedPublicClockLink(token, next);
            return next;
          });
          setView({ kind: "in", session: updated });
          setLastGps("ok");
          setPrecheckBlocked(false);
          setGpsAttachedMsg("Verified GPS attached to this shift.");
        } else {
          setError(
            String(
              data.message ||
                "Couldn't attach GPS to this shift right now. Try again.",
            ),
          );
        }
      } catch {
        setError(
          "Couldn't reach Spark to attach GPS. Check your signal and try again.",
        );
      } finally {
        setAttachingGps(false);
      }
    },
    [attachingGps, base, link?.timezone, token, view],
  );

  const handleManualFlush = () => {
    setFlushingNow(true);
    void flushQueues().finally(() => setFlushingNow(false));
  };

  if (view.kind === "missing") {
    return (
      <PublicDeadLink
        eyebrow="Shift check-in"
        title="Check-in link unavailable."
        message={view.message}
      />
    );
  }

  return (
    <PublicClockShell brand={link?.brand ?? null} label={link?.label}>
      {lostPunch ? (
        <LostPunchAlert
          lostPunch={lostPunch}
          onDismiss={() => {
            clearPublicClockLostPunch(token);
            setLostPunch(null);
          }}
        />
      ) : null}
      {queuedIn || queuedOut ? (
        <QueuedPunchBanner
          queuedIn={queuedIn}
          queuedOut={queuedOut}
          flushing={flushingNow}
          onSendNow={handleManualFlush}
        />
      ) : null}
      {view.kind === "loading" ? (
        <div
          style={card}
          aria-busy="true"
          aria-label="Loading check-in"
          data-testid="public-clock-skeleton"
        >
          <div className="skeleton-block rounded" style={{ height: 22, width: "48%" }} />
          <div
            className="skeleton-block rounded"
            style={{ height: 14, width: "78%", marginTop: 10 }}
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
              marginTop: 16,
            }}
          >
            <div className="skeleton-block rounded-xl" style={{ height: 46 }} />
            <div className="skeleton-block rounded-xl" style={{ height: 46 }} />
          </div>
          <div
            className="skeleton-block rounded-xl"
            style={{ height: 46, marginTop: 12 }}
          />
          <div
            className="skeleton-block rounded-xl"
            style={{ height: 46, marginTop: 12 }}
          />
          <div
            className="skeleton-block rounded-xl"
            style={{ height: 50, marginTop: 18 }}
          />
        </div>
      ) : null}
      {view.kind === "form" ? (
        <ClockInForm
          profile={profile}
          setProfile={setProfile}
          accent={accent}
          busy={busy}
          error={error}
          locationBlocked={precheckBlocked}
          onOpenLocationGuide={() => setShowLocationGuide(true)}
          onSubmit={clockIn}
          onClearProfile={() => {
            clearSavedProfile(token);
            setProfile({ ...EMPTY_PROFILE });
          }}
          onLostPhone={() => {
            setError(null);
            setView({ kind: "byEmail" });
          }}
        />
      ) : null}
      {view.kind === "in" ? (
        <ClockedIn
          session={view.session}
          accent={accent}
          busy={busy}
          error={error}
          gps={lastGps ?? view.session.clockInGps}
          queued={Boolean(queuedIn)}
          onClockOut={() => void clockOut({})}
          onOpenLocationGuide={() => setShowLocationGuide(true)}
          onAttachGps={() => void attachGpsToActiveShift()}
          attachingGps={attachingGps}
          gpsAttachedMsg={gpsAttachedMsg}
        />
      ) : null}
      {view.kind === "conflict" ? (
        <div style={card}>
          <h1 style={h1}>You're already checked in</h1>
          <p style={{ ...muted, marginTop: 8 }}>
            {view.session.firstName}, you checked in{" "}
            {timeIn(view.session.clockInAt, view.session.timezone)} at{" "}
            {view.session.address}. Check out of that shift before starting a new one.
          </p>
          <PrimaryButton
            accent={accent}
            busy={busy}
            onClick={() => void clockOut({ email: view.session.email })}
          >
            Check out now
          </PrimaryButton>
          <ErrorText error={error} />
          <button
            type="button"
            style={linkBtn}
            onClick={() => setView({ kind: "form" })}
          >
            Back
          </button>
        </div>
      ) : null}
      {view.kind === "byEmail" ? (
        <ClockOutByEmail
          initialEmail={profile.email}
          accent={accent}
          busy={busy}
          error={error}
          onSubmit={(email) => void clockOut({ email })}
          onBack={() => {
            setError(null);
            setView({ kind: "form" });
          }}
        />
      ) : null}
      {view.kind === "out" ? (
        <div style={card}>
          <p style={kicker}>
            {queuedOut ? "Check-out saved on this phone" : "Checked out"}
          </p>
          <h1 style={h1}>
            Thanks, {view.session.firstName}.{" "}
            {formatDuration(view.session.durationMinutes ?? 0)} logged.
          </h1>
          <dl style={facts}>
            <Fact label="In" first>
              {timeIn(view.session.clockInAt, view.session.timezone)}
              {queuedIn ? " (queued)" : ""}
            </Fact>
            {view.session.clockOutAt ? (
              <Fact label="Out">
                {timeIn(view.session.clockOutAt, view.session.timezone)}
                {queuedOut ? " (queued)" : ""}
              </Fact>
            ) : null}
            <Fact label="Where">{view.session.address}</Fact>
          </dl>
          <GpsNotice
            status={lastGps}
            onOpenGuide={() => setShowLocationGuide(true)}
          />
          {!queuedIn && !queuedOut ? (
            <PrimaryButton
              accent={accent}
              busy={null}
              onClick={() => {
                setLastGps(null);
                setGpsAttachedMsg(null);
                setView({ kind: "form" });
              }}
            >
              Check in for another shift
            </PrimaryButton>
          ) : null}
        </div>
      ) : null}
      <LocationPermissionModal
        open={showLocationGuide}
        onClose={() => setShowLocationGuide(false)}
        accentColor={accent}
        contextNote={
          view.kind === "in"
            ? "Your check-in is already saved without GPS. Follow the steps below, then tap Test location now to attach GPS to this shift."
            : view.kind === "out"
              ? "Your check-out is already saved. Allow location below so your next shift records GPS automatically."
              : "Allow location in 3 quick steps so your shift punch includes GPS."
        }
        onGranted={(coords) => {
          setPrecheckBlocked(false);
          if (view.kind === "in") {
            void attachGpsToActiveShift(coords);
          } else {
            setLastGps("ok");
          }
        }}
      />
    </PublicClockShell>
  );
}

export function QueuedPunchBanner({
  queuedIn,
  queuedOut,
  flushing,
  onSendNow,
}: {
  queuedIn: PendingPublicClockIn | null;
  queuedOut: PendingPublicClockOut | null;
  flushing: boolean;
  onSendNow: () => void;
}) {
  if (!queuedIn && !queuedOut) return null;
  return (
    <div
      role="status"
      data-testid="public-clock-queued-banner"
      style={{
        marginBottom: 14,
        padding: "12px 14px",
        borderRadius: "var(--spark-radius-control)",
        border: "1px solid rgba(180, 83, 9, 0.35)",
        background: "#fffbeb",
        color: "#78350f",
        fontSize: 13.5,
        lineHeight: 1.45,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>
        {queuedIn?.memoryOnly || queuedOut?.memoryOnly
          ? "Saved in this tab — keep this page open until signal returns"
          : "Saved offline — syncs automatically when signal returns"}
      </div>
      {queuedIn ? (
        <div>{offlineClockBanner(queuedIn.clientClockedInAt)}</div>
      ) : null}
      {queuedOut ? (
        <div style={{ marginTop: queuedIn ? 4 : 0 }}>
          {offlineClockOutBanner(queuedOut.clientClockedOutAt)}
        </div>
      ) : null}
      <div style={{ marginTop: 8 }}>
        <button
          type="button"
          disabled={flushing}
          onClick={onSendNow}
          style={{
            minHeight: 44,
            background: "#fff",
            border: "1px solid #92400e",
            color: "#78350f",
            borderRadius: "var(--spark-radius-control)",
            padding: "10px 14px",
            fontSize: 13,
            fontWeight: 600,
            cursor: flushing ? "wait" : "pointer",
          }}
        >
          {flushing ? "Syncing…" : "Send now"}
        </button>
      </div>
    </div>
  );
}

export function LostPunchAlert({
  lostPunch,
  onDismiss,
}: {
  lostPunch: LostPunch;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        marginBottom: 14,
        padding: "12px 14px",
        borderRadius: "var(--spark-radius-control)",
        border: "1px solid #b91c1c",
        background: "#fef2f2",
        color: "#7f1d1d",
        fontSize: 13.5,
        lineHeight: 1.45,
      }}
    >
      <strong>
        Your {formatSavedClockTime(lostPunch.at) || "saved"} clock-
        {lostPunch.kind === "in" ? "in" : "out"} couldn't be recorded.
      </strong>{" "}
      It was held while you had no service and the server rejected it afterwards.
      Let your manager know the time so your hours can be adjusted.
      <div style={{ marginTop: 8 }}>
        <button
          type="button"
          onClick={onDismiss}
          style={{
            minHeight: 44,
            background: "#fff",
            border: "1px solid #b91c1c",
            color: "#7f1d1d",
            borderRadius: "var(--spark-radius-control)",
            padding: "10px 14px",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}

function ClockInForm({
  profile,
  setProfile,
  accent,
  busy,
  error,
  locationBlocked,
  onOpenLocationGuide,
  onSubmit,
  onClearProfile,
  onLostPhone,
}: {
  profile: ClockProfile;
  setProfile: (p: ClockProfile) => void;
  accent: string;
  busy: string | null;
  error: string | null;
  locationBlocked?: boolean;
  onOpenLocationGuide: () => void;
  onSubmit: (e: FormEvent) => void;
  onClearProfile: () => void;
  onLostPhone: () => void;
}) {
  const field = (key: keyof ClockProfile) => ({
    value: profile[key],
    onChange: (e: { target: { value: string } }) =>
      setProfile({ ...profile, [key]: e.target.value }),
    required: true,
    style: input,
    disabled: Boolean(busy),
  });
  return (
    <form style={card} onSubmit={onSubmit}>
      <h1 style={h1}>Check in</h1>
      <p style={{ ...muted, marginTop: 6 }}>
        Fill this in once — your phone remembers it for next time.
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 10,
          marginTop: 14,
        }}
      >
        <label style={labelStyle}>
          First name
          <input {...field("firstName")} autoComplete="given-name" maxLength={80} />
        </label>
        <label style={labelStyle}>
          Last name
          <input {...field("lastName")} autoComplete="family-name" maxLength={80} />
        </label>
      </div>
      <label style={{ ...labelStyle, marginTop: 12 }}>
        Email
        <input
          {...field("email")}
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={254}
        />
      </label>
      <label style={{ ...labelStyle, marginTop: 12 }}>
        Market
        <input {...field("market")} placeholder="e.g. Phoenix" maxLength={120} />
      </label>
      <label style={{ ...labelStyle, marginTop: 12 }}>
        Address you're working at
        <input
          {...field("address")}
          autoComplete="street-address"
          placeholder="Store or venue address"
          maxLength={300}
        />
      </label>
      {(profile.firstName ||
        profile.lastName ||
        profile.email ||
        profile.market ||
        profile.address) ? (
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={onClearProfile}
            style={{
              background: "transparent",
              border: "none",
              padding: "6px 2px",
              fontSize: 12,
              fontWeight: 600,
              color: "#5b6469",
              textDecoration: "underline",
              cursor: "pointer",
            }}
          >
            Clear saved info
          </button>
        </div>
      ) : null}
      {locationBlocked ? (
        <div
          role="status"
          data-testid="public-clock-location-blocked"
          style={{
            marginTop: 14,
            fontSize: 13,
            lineHeight: 1.45,
            background: "rgba(239,90,42,0.08)",
            border: "1px solid rgba(239,90,42,0.3)",
            color: "#9a3412",
            borderRadius: "var(--spark-radius-control)",
            padding: "10px 12px",
          }}
        >
          <div>
            Location is currently blocked for this site. Turn it on before
            checking in so your punch includes GPS.
          </div>
          <InlineLocationRecoverySteps />
          <button
            type="button"
            onClick={onOpenLocationGuide}
            style={{
              marginTop: 10,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: 44,
              background: "#ffffff",
              border: "1px solid rgba(154,52,18,0.38)",
              color: "#9a3412",
              borderRadius: "var(--spark-radius-control)",
              padding: "10px 14px",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            How to allow location →
          </button>
        </div>
      ) : null}
      <p style={{ ...hint, marginTop: 14 }}>
        When you tap Check in, your phone will ask to share your location. Spark
        saves it once when you check in and once when you check out — never in
        between. If you say no, you can still check in.{" "}
        <a
          href="/privacy-policy#location"
          target="_blank"
          rel="noreferrer"
          style={{ color: "inherit", textDecoration: "underline" }}
        >
          Privacy Policy
        </a>
      </p>
      <PrimaryButton accent={accent} busy={busy} type="submit">
        Check in
      </PrimaryButton>
      <ErrorText error={error} />
      <button
        type="button"
        style={linkBtn}
        onClick={onLostPhone}
        disabled={Boolean(busy)}
      >
        Already checked in on another phone? Check out with your email
      </button>
    </form>
  );
}

export function ClockedIn({
  session,
  accent,
  busy,
  error,
  gps,
  queued,
  onClockOut,
  onOpenLocationGuide,
  onAttachGps,
  attachingGps,
  gpsAttachedMsg,
  nowMs,
}: {
  session: Session;
  accent: string;
  busy: string | null;
  error: string | null;
  gps: GpsStatus | null;
  queued?: boolean;
  onClockOut: () => void;
  onOpenLocationGuide: () => void;
  onAttachGps?: () => void;
  attachingGps?: boolean;
  gpsAttachedMsg?: string | null;
  nowMs?: number;
}) {
  const [tickNowMs, setTickNowMs] = useState(() => nowMs ?? Date.now());

  useEffect(() => {
    if (nowMs !== undefined) return;
    const id = window.setInterval(() => setTickNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [nowMs]);

  const effectiveNowMs = nowMs ?? tickNowMs;
  const elapsedDisplay = formatElapsedClock(session.clockInAt, effectiveNowMs);
  const trackAccent = safeButtonAccent(accent);
  const trackInk = inkOnAccent(trackAccent);

  return (
    <div style={card}>
      <h1
        style={{
          ...h1,
          textAlign: "center",
          fontSize: 19,
          fontWeight: 700,
          color: "#171a1c",
        }}
      >
        {session.firstName}, you&apos;re checked in
      </h1>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          marginTop: 14,
          padding: "20px 14px 18px",
          borderRadius: "var(--spark-radius-control)",
          background: "#f2f4f4",
          border: "1px solid rgba(23, 26, 28, 0.08)",
        }}
      >
        <div
          data-testid="public-clock-elapsed-timer"
          style={{
            fontFamily:
              "var(--font-display, 'Geist', system-ui, -apple-system, sans-serif)",
            fontSize: "clamp(42px, 12vw, 54px)",
            fontWeight: 700,
            lineHeight: 1.04,
            letterSpacing: "-0.03em",
            fontVariantNumeric: "tabular-nums",
            color: "#171a1c",
          }}
        >
          {elapsedDisplay}
        </div>
        <span
          data-testid="public-clock-status-pill"
          style={{
            marginTop: 10,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 12px",
            borderRadius: "var(--spark-radius-control)",
            fontSize: 12.5,
            fontWeight: 700,
            background: queued
              ? "rgba(180, 83, 9, 0.12)"
              : "var(--spark-ok-bg, rgba(23, 104, 62, 0.11))",
            color: queued ? "#92400e" : "var(--spark-ok-ink, #17683e)",
            border: queued
              ? "1px solid rgba(180, 83, 9, 0.28)"
              : "1px solid var(--spark-ok-border, rgba(23, 104, 62, 0.28))",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              background: queued ? "#d97706" : "var(--spark-ok-ink, #17683e)",
              flexShrink: 0,
            }}
          />
          <span>{queued ? "Checked in · Queued offline" : "Checked in"}</span>
        </span>
      </div>

      <dl style={facts}>
        <Fact label="Since" first>
          {timeIn(session.clockInAt, session.timezone)}
        </Fact>
        <Fact label="Where">{session.address}</Fact>
        <Fact label="Market">{session.market}</Fact>
      </dl>

      <GpsNotice
        status={gps}
        onOpenGuide={onOpenLocationGuide}
        onAttachGps={onAttachGps}
        attachingGps={attachingGps}
        attachedMessage={gpsAttachedMsg}
      />

      <p style={{ ...hint, marginTop: 14, textAlign: "center" }}>
        Keep this page handy. Slide to check out when your shift ends.
      </p>

      <div data-testid="public-clock-out-swipe" style={{ marginTop: 14 }}>
        <SwipeToConfirm
          label="Check out"
          busyLabel={busy || "Checking out…"}
          doneLabel="Checked out"
          accent={trackAccent}
          textColor={trackInk}
          busy={Boolean(busy)}
          disabled={Boolean(busy)}
          onConfirm={onClockOut}
        />
      </div>
      <ErrorText error={error} />
    </div>
  );
}

function ClockOutByEmail({
  initialEmail,
  accent,
  busy,
  error,
  onSubmit,
  onBack,
}: {
  initialEmail: string;
  accent: string;
  busy: string | null;
  error: string | null;
  onSubmit: (email: string) => void;
  onBack: () => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  return (
    <form
      style={card}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(email.trim());
      }}
    >
      <h1 style={h1}>Check out with your email</h1>
      <p style={{ ...muted, marginTop: 6 }}>Use the email you checked in with.</p>
      <label style={{ ...labelStyle, marginTop: 12 }}>
        Email
        <input
          style={input}
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          disabled={Boolean(busy)}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <PrimaryButton accent={accent} busy={busy} type="submit">
        Check out
      </PrimaryButton>
      <ErrorText error={error} />
      <button
        type="button"
        style={linkBtn}
        onClick={onBack}
        disabled={Boolean(busy)}
      >
        Back to check in
      </button>
    </form>
  );
}

function InlineLocationRecoverySteps() {
  return (
    <ul
      data-testid="public-clock-location-recovery-steps"
      style={{
        margin: "8px 0 0",
        padding: "8px 10px 8px 24px",
        borderRadius: "var(--spark-radius-control)",
        background: "rgba(255,255,255,0.72)",
        border: "1px solid rgba(154,52,18,0.18)",
        fontSize: 12.5,
        lineHeight: 1.45,
        color: "#7c2d12",
      }}
    >
      <li>
        <strong>iPhone / Safari:</strong> Settings → Safari → Location → Allow
        (or tap <strong>aA</strong> in the address bar → Website Settings).
      </li>
      <li>
        <strong>Chrome:</strong> Tap the <strong>lock / tune icon</strong> in
        the address bar → Site settings → Location → Allow, then reload.
      </li>
    </ul>
  );
}

export function GpsNotice({
  status,
  onOpenGuide,
  onAttachGps,
  attachingGps = false,
  attachedMessage = null,
}: {
  status: GpsStatus | null;
  onOpenGuide?: () => void;
  onAttachGps?: () => void;
  attachingGps?: boolean;
  attachedMessage?: string | null;
}) {
  if (status === "ok") {
    return (
      <div
        role="status"
        data-testid="public-clock-gps-verified"
        style={{
          marginTop: 14,
          display: attachedMessage ? "flex" : "inline-flex",
          alignItems: "center",
          gap: 7,
          fontSize: 13,
          lineHeight: 1.4,
          background: "var(--spark-ok-bg, rgba(23, 104, 62, 0.11))",
          border: "1px solid var(--spark-ok-border, rgba(23, 104, 62, 0.28))",
          color: "var(--spark-ok-ink, #17683e)",
          borderRadius: attachedMessage ? 12 : 999,
          padding: attachedMessage ? "10px 12px" : "6px 12px",
          fontWeight: 600,
          boxSizing: "border-box",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 8,
            height: 8,
            borderRadius: 999,
            background: "var(--spark-ok-ink, #17683e)",
            flexShrink: 0,
          }}
        />
        <span>{attachedMessage || "GPS verified"}</span>
      </div>
    );
  }
  const note = gpsNote(status);
  if (!note) return null;
  return (
    <div
      role="status"
      style={{
        marginTop: 14,
        fontSize: 13,
        lineHeight: 1.45,
        background: "rgba(239,90,42,0.08)",
        border: "1px solid rgba(239,90,42,0.3)",
        color: "#9a3412",
        borderRadius: "var(--spark-radius-control)",
        padding: "12px 12px",
      }}
    >
      <p style={{ margin: 0 }}>{note}</p>
      {status === "denied" ? <InlineLocationRecoverySteps /> : null}
      {onAttachGps || (status === "denied" && onOpenGuide) ? (
        <div
          style={{
            marginTop: 10,
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "center",
          }}
        >
          {onAttachGps ? (
            <button
              type="button"
              onClick={onAttachGps}
              disabled={attachingGps}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 44,
                background: "#171a1c",
                border: "1px solid #171a1c",
                color: "#ffffff",
                borderRadius: "var(--spark-radius-control)",
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 700,
                cursor: attachingGps ? "wait" : "pointer",
                opacity: attachingGps ? 0.6 : 1,
              }}
            >
              {attachingGps ? "Capturing GPS…" : "Attach GPS to this shift"}
            </button>
          ) : null}
          {status === "denied" && onOpenGuide ? (
            <button
              type="button"
              onClick={onOpenGuide}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 44,
                background: "#ffffff",
                border: "1px solid rgba(154,52,18,0.38)",
                color: "#9a3412",
                borderRadius: "var(--spark-radius-control)",
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              How to allow location →
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PrimaryButton({
  accent,
  busy,
  onClick,
  type = "button",
  children,
}: {
  accent: string;
  busy: string | null;
  onClick?: () => void;
  type?: "button" | "submit";
  children: ReactNode;
}) {
  const bg = safeButtonAccent(accent);
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={Boolean(busy)}
      style={{
        marginTop: 16,
        width: "100%",
        minHeight: 50,
        padding: "14px 16px",
        borderRadius: "var(--spark-radius-control)",
        border: "none",
        fontSize: 16,
        fontWeight: 700,
        background: bg,
        color: inkOnAccent(bg),
        opacity: busy ? 0.65 : 1,
        cursor: busy ? "wait" : "pointer",
      }}
    >
      {busy || children}
    </button>
  );
}

function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" style={{ color: ORANGE, fontSize: 13, marginTop: 10, marginBottom: 0 }}>
      {error}
    </p>
  );
}

function Fact({
  label,
  children,
  first = false,
}: {
  label: string;
  children: ReactNode;
  first?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 0",
        borderTop: first ? "none" : "1px solid rgba(23, 26, 28, 0.08)",
        fontSize: 14,
        lineHeight: 1.4,
      }}
    >
      <dt style={{ minWidth: 58, color: "#5b6469", fontWeight: 500, flexShrink: 0 }}>
        {label}
      </dt>
      <dd style={{ margin: 0, color: "#171a1c", fontWeight: 500, textAlign: "right" }}>
        {children}
      </dd>
    </div>
  );
}

export function PublicClockShell({
  brand,
  label,
  children,
}: {
  brand: Brand | null;
  label?: string;
  children: ReactNode;
}) {
  return (
    <div data-spark-mode="light" style={wrap}>
      <div style={{ width: "100%", maxWidth: 480 }}>
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
            <a href={IGNITE_HOME} style={{ display: "inline-flex", alignItems: "center" }}>
              <img
                src="/legal/spark-logo.png"
                alt="Spark by Ignite"
                style={{ height: 34, width: "auto" }}
              />
            </a>
            {label ? (
              <span
                data-testid="public-clock-subtitle"
                style={{
                  fontSize: 12.5,
                  fontWeight: 500,
                  color: "#5b6469",
                  lineHeight: 1.3,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {label}
              </span>
            ) : null}
          </div>
          {brand ? (
            <TenantLogo
              variant="header"
              tone="light"
              name={brand.name}
              requestUrlName={brand.requestUrlName}
              image={brand.image}
              logoUrl={brand.logoUrl}
            />
          ) : null}
        </header>
        {children}
      </div>
    </div>
  );
}

const wrap: CSSProperties = {
  minHeight: "100dvh",
  background: "#ffffff",
  color: "#171a1c",
  display: "flex",
  justifyContent: "center",
  alignItems: "flex-start",
  padding: "36px 18px 56px",
  fontFamily: "var(--font-body)",
};
const card: CSSProperties = {
  background: "#fff",
  border: "1px solid rgba(0,0,0,0.08)",
  borderRadius: "var(--spark-radius-control)",
  padding: 18,
};
const h1: CSSProperties = { fontSize: 20, fontWeight: 700, margin: 0, lineHeight: 1.25 };
const muted: CSSProperties = { fontSize: 14, color: "#5b6469", margin: 0, lineHeight: 1.45 };
const hint: CSSProperties = { fontSize: 12.5, color: "#5b6469", margin: 0, lineHeight: 1.45 };
const kicker: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: "#5b6469",
  margin: "0 0 6px",
};
const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  color: "#434a4e",
};
const input: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  fontSize: 16,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(0,0,0,0.15)",
  background: "#fff",
  color: "#14181a",
  marginTop: 6,
  outline: "none",
  fontWeight: 400,
};
const facts: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  margin: "16px 0 0",
  borderTop: "1px solid rgba(23, 26, 28, 0.08)",
  borderBottom: "1px solid rgba(23, 26, 28, 0.08)",
};
const linkBtn: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 44,
  padding: "8px 12px",
  margin: "10px auto 0",
  background: "transparent",
  border: "none",
  color: "#5b6469",
  fontSize: 13,
  textDecoration: "underline",
  cursor: "pointer",
};
