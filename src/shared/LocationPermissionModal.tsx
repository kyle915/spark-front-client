import { useEffect, useState } from "react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import {
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import {
  LOCATION_GUIDE_SPECS,
  LOCATION_GUIDE_TAB_ORDER,
  detectLocationGuidePlatform,
  isInAppWebview,
  type LocationGuidePlatform,
  type LocationGuideSpec,
} from "./locationPermissionGuide";

export type GrantedGpsCoords = {
  lat: number;
  lng: number;
  accuracy: number | null;
};

type TestState = "idle" | "testing" | "granted" | "still_denied" | "unavailable";

function AddressBarDiagram({ kind }: { kind: LocationGuideSpec["barDiagramKind"] }) {
  const host =
    typeof window !== "undefined" && window.location?.host
      ? window.location.host
      : "client.igniteproductions.co";

  if (kind === "ios_settings") {
    return (
      <div
        aria-hidden
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 12px",
          borderRadius: "var(--spark-radius-control)",
          background: "#f2f4f4",
          border: "1px solid #e1e5e6",
          fontSize: 12.5,
          color: "#171a1c",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "4px 9px",
            borderRadius: "var(--spark-radius-control)",
            background: "#171a1c",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: 12.5,
          }}
        >
          iPhone Settings
        </span>
        <span style={{ color: "#5b6469" }}>→</span>
        <span style={{ fontWeight: 600 }}>Chrome</span>
        <span style={{ color: "#5b6469" }}>→</span>
        <span style={{ fontWeight: 700, color: "#17683e" }}>Location: While Using</span>
      </div>
    );
  }

  return (
    <div
      aria-hidden
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "9px 12px",
        borderRadius: "var(--spark-radius-control)",
        background: "#171a1c",
        color: "#ffffff",
        fontSize: 13,
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          padding: "4px 9px",
          borderRadius: "var(--spark-radius-control)",
          background: "#ef5a2a",
          color: "#ffffff",
          fontWeight: 700,
          fontSize: 12.5,
          boxShadow: "0 0 0 3px rgba(239, 90, 42, 0.28)",
          flexShrink: 0,
        }}
      >
        {kind === "android_tune" ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <line x1="4" y1="8" x2="20" y2="8" />
            <circle cx="9" cy="8" r="2.5" fill="#ef5a2a" />
            <line x1="4" y1="16" x2="20" y2="16" />
            <circle cx="15" cy="16" r="2.5" fill="#ef5a2a" />
          </svg>
        ) : kind === "ios_safari_aa" ? (
          <span>aA / ▤</span>
        ) : (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        )}
        <span>Tap here</span>
      </span>
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          opacity: 0.88,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: 12,
        }}
      >
        {host}
      </span>
    </div>
  );
}

export function LocationPermissionModal({
  open,
  onClose,
  onGranted,
  accentColor,
  contextNote,
}: {
  open: boolean;
  onClose: () => void;
  /** Fired with fresh coordinates when the BA unblocks location and taps Test location. */
  onGranted?: (coords: GrantedGpsCoords) => void;
  accentColor?: string | null;
  /** Optional subtitle explaining whether their punch already saved without GPS. */
  contextNote?: string;
}) {
  const [platform, setPlatform] = useState<LocationGuidePlatform>(() =>
    detectLocationGuidePlatform(),
  );
  const [testState, setTestState] = useState<TestState>("idle");
  const inAppWebview = isInAppWebview();

  useEscapeClose(open, onClose, { priority: LAYER_PRIORITY.TOP });

  useEffect(() => {
    if (open) {
      setPlatform(detectLocationGuidePlatform());
      setTestState("idle");
    }
  }, [open]);

  if (!open) return null;

  const spec = LOCATION_GUIDE_SPECS[platform];
  const accent = safeButtonAccent(accentColor || "#171a1c");
  const accentInk = inkOnAccent(accent);

  const runLiveTest = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setTestState("unavailable");
      return;
    }
    setTestState("testing");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setTestState("granted");
        onGranted?.({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : null,
        });
      },
      (err) => {
        setTestState(err?.code === 1 ? "still_denied" : "unavailable");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="spark-loc-guide-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "rgba(15, 17, 21, 0.62)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        padding: "16px 12px calc(12px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 460,
          maxHeight: "calc(100dvh - 32px)",
          overflowY: "auto",
          background: "#ffffff",
          color: "#171a1c",
          borderRadius: "var(--spark-radius-control)",
          border: "1px solid #e1e5e6",
          boxShadow: "0 24px 48px rgba(0, 0, 0, 0.28)",
          padding: "20px 18px 18px",
          fontFamily:
            "var(--font-body, 'Geist', system-ui, -apple-system, sans-serif)",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "3px 9px",
                borderRadius: "var(--spark-radius-control)",
                fontSize: 12,
                fontWeight: 700,
                background:
                  testState === "granted"
                    ? "rgba(23, 104, 62, 0.12)"
                    : "rgba(239, 90, 42, 0.12)",
                color: testState === "granted" ? "#17683e" : "#9a3412",
                marginBottom: 8,
              }}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z" />
                <circle cx="12" cy="10" r="2.5" />
              </svg>
              {testState === "granted" ? "Location enabled" : "Location blocked"}
            </div>
            <h2
              id="spark-loc-guide-title"
              style={{
                fontSize: 19,
                fontWeight: 700,
                letterSpacing: "-0.02em",
                margin: 0,
                lineHeight: 1.25,
                color: "#171a1c",
              }}
            >
              {testState === "granted"
                ? "You're all set — GPS is active"
                : spec.heading}
            </h2>
            {contextNote ? (
              <p
                style={{
                  fontSize: 13,
                  lineHeight: 1.45,
                  color: "#5b6469",
                  margin: "6px 0 0",
                }}
              >
                {contextNote}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location instructions"
            className="spark-press"
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: "1px solid #e1e5e6",
              background: "#f2f4f4",
              color: "#434a4e",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
              fontSize: 18,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        {testState === "granted" ? (
          <div style={{ marginTop: 16 }}>
            <div
              role="status"
              style={{
                padding: "12px 14px",
                borderRadius: "var(--spark-radius-control)",
                background: "rgba(23, 104, 62, 0.09)",
                border: "1px solid rgba(23, 104, 62, 0.28)",
                color: "#17683e",
                fontSize: 13.5,
                lineHeight: 1.45,
                fontWeight: 600,
              }}
            >
              Location permission is now working for Spark on this phone.
            </div>
            <button
              type="button"
              onClick={onClose}
              className="spark-press"
              style={{
                marginTop: 14,
                width: "100%",
                padding: "13px 16px",
                borderRadius: "var(--spark-radius-control)",
                border: "none",
                background: accent,
                color: accentInk,
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {inAppWebview ? (
              <div
                role="note"
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: "var(--spark-radius-control)",
                  background: "#fffbeb",
                  border: "1px solid rgba(180, 83, 9, 0.32)",
                  color: "#78350f",
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                <strong>Opened inside an app?</strong> Tap the{" "}
                <strong>•••</strong> or browser icon in the corner and choose{" "}
                <strong>Open in Safari / Open in Chrome</strong> first — in-app
                previews often block GPS.
              </div>
            ) : null}

            {/* Platform switcher pills */}
            <div
              role="tablist"
              aria-label="Phone or browser type"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                marginTop: 14,
              }}
            >
              {LOCATION_GUIDE_TAB_ORDER.map((tabId) => {
                const tab = LOCATION_GUIDE_SPECS[tabId];
                const active = platform === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setPlatform(tabId);
                      if (testState === "still_denied") setTestState("idle");
                    }}
                    className="spark-press"
                    style={{
                      padding: "5px 11px",
                      borderRadius: "var(--spark-radius-control)",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      border: active ? "1px solid #171a1c" : "1px solid #d5d9da",
                      background: active ? "#171a1c" : "#f2f4f4",
                      color: active ? "#ffffff" : "#434a4e",
                    }}
                  >
                    {tab.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Visual address-bar cue */}
            <div style={{ marginTop: 14 }}>
              <AddressBarDiagram kind={spec.barDiagramKind} />
              <p
                style={{
                  fontSize: 12,
                  color: "#5b6469",
                  margin: "6px 2px 0",
                  lineHeight: 1.4,
                }}
              >
                {spec.barCaption}
              </p>
            </div>

            {/* If still denied after testing, elevate OS fallback to the top */}
            {testState === "still_denied" ? (
              <div
                role="alert"
                style={{
                  marginTop: 14,
                  padding: "11px 13px",
                  borderRadius: "var(--spark-radius-control)",
                  background: "rgba(239, 90, 42, 0.09)",
                  border: "1px solid rgba(239, 90, 42, 0.35)",
                  color: "#9a3412",
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                <strong style={{ display: "block", marginBottom: 3 }}>
                  {spec.osFallbackTitle}
                </strong>
                {spec.osFallbackDetail}
              </div>
            ) : null}

            {testState === "unavailable" ? (
              <div
                role="alert"
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: "var(--spark-radius-control)",
                  background: "#fffbeb",
                  border: "1px solid rgba(180, 83, 9, 0.32)",
                  color: "#78350f",
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                Permission isn&apos;t blocked, cleanup looks good — your phone
                just couldn&apos;t get a GPS signal indoors yet. Step near a
                window or tap Test location again.
              </div>
            ) : null}

            {/* Numbered step list */}
            <ol
              style={{
                listStyle: "none",
                padding: 0,
                margin: "14px 0 0",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {spec.steps.map((stepItem, idx) => (
                <li
                  key={stepItem.title}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: "10px 12px",
                    borderRadius: "var(--spark-radius-control)",
                    background: "#f2f4f4",
                    border: "1px solid #ede9fe00",
                  }}
                >
                  <span
                    className="tab-num"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      background: "#171a1c",
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: "#171a1c",
                        lineHeight: 1.3,
                      }}
                    >
                      {stepItem.title}
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "#5b6469",
                        marginTop: 2,
                        lineHeight: 1.42,
                      }}
                    >
                      {stepItem.detail}
                    </div>
                  </div>
                </li>
              ))}
            </ol>

            {testState !== "still_denied" ? (
              <p
                style={{
                  fontSize: 12,
                  color: "#5b6469",
                  margin: "10px 2px 0",
                  lineHeight: 1.42,
                }}
              >
                <strong>{spec.osFallbackTitle}:</strong> {spec.osFallbackDetail}
              </p>
            ) : null}

            {/* Actions */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                marginTop: 16,
              }}
            >
              <button
                type="button"
                disabled={testState === "testing"}
                onClick={runLiveTest}
                className="spark-press"
                style={{
                  width: "100%",
                  padding: "13px 16px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "none",
                  background: accent,
                  color: accentInk,
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: testState === "testing" ? "wait" : "pointer",
                  opacity: testState === "testing" ? 0.7 : 1,
                }}
              >
                {testState === "testing"
                  ? "Checking location…"
                  : "Test location now"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="spark-press"
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "1px solid #e1e5e6",
                  background: "#ffffff",
                  color: "#5b6469",
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Continue without GPS
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default LocationPermissionModal;
