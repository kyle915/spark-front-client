import { useState, type CSSProperties } from "react";
import { MapPin } from "lucide-react";
import { requestCheckinBackgroundSync } from "@/public/registerCheckinPwa";
import { fmtTime } from "./checkinHelpers";
import { card, input, label, primaryBtn, secondaryBtn } from "./checkinStyles";
import type { Clock, Mileage, SamplingStop } from "./checkinTypes";
import { isOfflineClockFailure } from "./offlineClock";
import {
  deriveEffectiveRoamingState,
  enqueueRoamingAction,
  offlineRoamingBanner,
  type PendingRoamingAction,
} from "./offlineRoaming";

function MapAddressLink({
  address,
  style,
}: {
  address: string;
  style?: CSSProperties;
}) {
  return (
    <a
      href={`https://maps.google.com/?q=${encodeURIComponent(address.trim())}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Open ${address} in Maps`}
      style={{
        color: "inherit",
        textDecoration: "underline",
        textUnderlineOffset: 3,
        textDecorationColor: "rgba(28, 25, 23, 0.35)",
        ...style,
      }}
    >
      {address}
    </a>
  );
}

export default function RoamingShiftCards({
  code,
  token,
  accent,
  showStopCard,
  stops,
  mileage,
  effectiveClock,
  queuedRoaming,
  onRoamingQueued,
  onPost,
  onRefresh,
  onMessage,
  onGpsDenied,
}: {
  code: string;
  token: string;
  accent: string;
  showStopCard: boolean;
  stops: SamplingStop[];
  mileage: Mileage | undefined;
  effectiveClock: Clock["state"];
  queuedRoaming: PendingRoamingAction[];
  onRoamingQueued: (next: PendingRoamingAction[]) => void;
  onPost: (
    path: string,
    body: Record<string, unknown>,
    timeoutMs?: number,
  ) => Promise<Response>;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string | null) => void;
  onGpsDenied: () => void;
}) {
  const [driveBusy, setDriveBusy] = useState(false);
  const [stopBusy, setStopBusy] = useState(false);
  const [stopName, setStopName] = useState("");

  const drive = (action: "start" | "stop") => {
    onMessage(null);
    setDriveBusy(true);
    const kind = action === "start" ? "mileage_start" : "mileage_stop";
    const queueOfflineDrive = (coords: { latitude?: number; longitude?: number }) => {
      const next = enqueueRoamingAction({
        code,
        token,
        kind,
        ...coords,
      });
      onRoamingQueued(next);
      requestCheckinBackgroundSync();
      onMessage(offlineRoamingBanner(kind));
    };
    const send = (coords: { latitude?: number; longitude?: number }) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        queueOfflineDrive(coords);
        setDriveBusy(false);
        return;
      }
      void onPost(`mileage/${action}`, coords)
        .then(async (res) => {
          if (isOfflineClockFailure({ status: res.status })) {
            queueOfflineDrive(coords);
            return;
          }
          const json = (await res.json()) as { message?: string; warning?: string };
          if (!res.ok) onMessage(json.message || "Couldn't update the drive.");
          else if (json.warning) onMessage(json.warning);
        })
        .catch((err) => {
          if (isOfflineClockFailure({ error: err })) {
            queueOfflineDrive(coords);
          } else {
            onMessage("Network error. Try again.");
          }
        })
        .finally(async () => {
          setDriveBusy(false);
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            await onRefresh();
          }
        });
    };
    if (!navigator.geolocation) {
      setDriveBusy(false);
      onMessage("This phone can't share location, so we can't log the drive.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        send({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      (geoErr) => {
        if (geoErr?.code === 1) {
          onGpsDenied();
        }
        // A Start with no fix is useless — refuse it rather than open a leg
        // that can never produce a distance. A Stop still goes through so the
        // BA is never stuck with a running timer.
        if (action === "start") {
          setDriveBusy(false);
          onMessage("Turn on location to log your drive.");
        } else {
          send({});
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const logStop = () => {
    onMessage(null);
    setStopBusy(true);
    const trimmedName = stopName.trim();
    const queueOfflineStop = (coords: { latitude?: number; longitude?: number }) => {
      const next = enqueueRoamingAction({
        code,
        token,
        kind: "sampling_stop",
        name: trimmedName,
        ...coords,
      });
      onRoamingQueued(next);
      setStopName("");
      requestCheckinBackgroundSync();
      onMessage(offlineRoamingBanner("sampling_stop"));
    };
    const send = (coords: { latitude?: number; longitude?: number }) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        queueOfflineStop(coords);
        setStopBusy(false);
        return;
      }
      void onPost("sampling-stop", { ...coords, name: stopName })
        .then(async (res) => {
          if (isOfflineClockFailure({ status: res.status })) {
            queueOfflineStop(coords);
            return;
          }
          const json = (await res.json()) as { message?: string };
          if (!res.ok) onMessage(json.message || "Couldn't log that stop.");
          else setStopName("");
        })
        .catch((err) => {
          if (isOfflineClockFailure({ error: err })) {
            queueOfflineStop(coords);
          } else {
            onMessage("Network error. Try again.");
          }
        })
        .finally(async () => {
          setStopBusy(false);
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            await onRefresh();
          }
        });
    };
    if (!navigator.geolocation) {
      // No GPS is survivable — a typed name still records where they were.
      send({});
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        send({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      () => send({}),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const effectiveRoaming = deriveEffectiveRoamingState(
    Boolean(mileage?.active),
    queuedRoaming,
  );

  return (
    <>
      {showStopCard ? (
        <div style={card}>
          <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>
            Log your stop
          </p>
          <p style={{ color: "#44403c", fontSize: 12, opacity: 1, margin: "4px 0 10px" }}>
            Where are you sampling? Tap this at each spot. We grab the
            location for you — the name is just so you recognise it later.
          </p>
          <label htmlFor="checkin-stop-name" style={label}>
            Spot name (optional)
          </label>
          <input
            id="checkin-stop-name"
            style={{ ...input, marginTop: 0 }}
            placeholder="e.g. Whole Foods patio"
            value={stopName}
            onChange={(e) => setStopName(e.target.value)}
          />
          <button
            style={{
              ...secondaryBtn,
              width: "100%",
              margin: "8px 0 0",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
            disabled={stopBusy}
            onClick={logStop}
          >
            <MapPin size={15} strokeWidth={1.85} aria-hidden />
            <span>{stopBusy ? "Logging…" : "Log this stop"}</span>
          </button>

          {stops.length > 0 || effectiveRoaming.pendingStops.length > 0 ? (
            <div style={{ marginTop: 12 }}>
              <p
                className="mono"
                style={{ fontSize: 11, opacity: 0.5, margin: "0 0 6px", letterSpacing: "0.1em" }}
              >
                {stops.length + effectiveRoaming.pendingStops.length} STOP
                {stops.length + effectiveRoaming.pendingStops.length === 1 ? "" : "S"} TODAY
              </p>
              {stops.map((st, i) => (
                <div
                  key={st.uuid}
                  style={{
                    display: "flex",
                    gap: 8,
                    fontSize: 13,
                    padding: "6px 0",
                    borderTop: i === 0 ? "none" : "1px solid rgba(0,0,0,0.06)",
                  }}
                >
                  <span style={{ opacity: 0.45, minWidth: 18 }}>{i + 1}.</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {st.name || (st.address ? <MapAddressLink address={st.address} /> : "Logged stop")}
                    {st.name && st.address ? (
                      <span style={{ display: "block", fontSize: 11, opacity: 0.7 }}>
                        <MapAddressLink address={st.address} />
                      </span>
                    ) : null}
                  </span>
                  <span style={{ opacity: 0.55, whiteSpace: "nowrap" }}>
                    {fmtTime(st.recordedAt)}
                  </span>
                </div>
              ))}
              {effectiveRoaming.pendingStops.map((st, idx) => (
                <div
                  key={st.id}
                  style={{
                    display: "flex",
                    gap: 8,
                    fontSize: 13,
                    padding: "6px 0",
                    borderTop:
                      stops.length === 0 && idx === 0
                        ? "none"
                        : "1px solid rgba(0,0,0,0.06)",
                  }}
                >
                  <span style={{ opacity: 0.45, minWidth: 18 }}>
                    {stops.length + idx + 1}.
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {st.name || "Saved offline stop"}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#9a3412",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Pending sync
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {mileage?.enabled && effectiveClock === "clocked_in" ? (
        <div style={card}>
          <div
            className="row"
            style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
          >
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
              {effectiveRoaming.driveActive ? "Drive in progress" : "Driving for this event?"}
            </span>
            <button
              style={effectiveRoaming.driveActive ? secondaryBtn : primaryBtn(accent)}
              disabled={driveBusy}
              onClick={() => drive(effectiveRoaming.driveActive ? "stop" : "start")}
            >
              {driveBusy
                ? "One sec…"
                : effectiveRoaming.driveActive
                  ? "Stop drive"
                  : "Start drive"}
            </button>
          </div>
          {effectiveRoaming.pendingDriveCount > 0 ? (
            <p style={{ fontSize: 12, fontWeight: 600, color: "#9a3412", margin: "8px 0 0" }}>
              {effectiveRoaming.pendingDriveCount} drive update
              {effectiveRoaming.pendingDriveCount === 1 ? "" : "s"} saved offline — will sync automatically.
            </p>
          ) : null}

          {mileage.legs.length > 0 ? (
            <p style={{ fontSize: 13, marginTop: 10 }}>
              {mileage.legs.length} trip{mileage.legs.length === 1 ? "" : "s"} ·{" "}
              <strong>{mileage.totalMiles} mi</strong>
              {mileage.totalAmount > 0 ? (
                <>
                  {" "}
                  · <strong>${mileage.totalAmount.toFixed(2)}</strong>
                </>
              ) : null}
            </p>
          ) : null}

          <p style={{ color: "#44403c", fontSize: 12, opacity: 1, marginTop: 8 }}>
            {effectiveRoaming.driveActive
              ? "Tap Stop when you park. We measure the driving distance between where you started and where you stopped."
              : "Tap Start before you pull away, Stop when you park. Log each leg separately."}
          </p>
        </div>
      ) : null}
    </>
  );
}
