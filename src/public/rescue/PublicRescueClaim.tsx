import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  ShieldAlert,
  Zap,
} from "lucide-react";

export interface RescueShiftPayload {
  ok: boolean;
  alertUuid?: string;
  status?: string;
  canClaim?: boolean;
  alreadyAssignedToYou?: boolean;
  alreadyCovered?: boolean;
  claimedByName?: string | null;
  brandName?: string;
  venue?: string;
  address?: string;
  shiftDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  baName?: string;
  checkinUrl?: string;
  message?: string;
  error?: string;
}

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

export const RescueClaimCardView: React.FC<{
  info: RescueShiftPayload;
  claiming: boolean;
  error: string | null;
  onClaim: () => void;
}> = ({ info, claiming, error, onClaim }) => {
  const timeWindow = [info.startTime, info.endTime].filter(Boolean).join(" – ");
  const isConfirmed = Boolean(info.alreadyAssignedToYou);
  const isCoveredByOther = Boolean(
    info.alreadyCovered || (!info.canClaim && !isConfirmed),
  );

  return (
    <main
      className="min-h-[100dvh] flex items-start justify-center px-4 py-8 sm:py-12"
      style={{ background: "#faf7f1", color: "#14160f" }}
    >
      <div
        data-testid="public-rescue-claim-card"
        className="w-full max-w-md rounded-2xl overflow-hidden shadow-sm"
        style={{ background: "#ffffff", border: "1px solid #e2e4d8" }}
      >
        <div
          className="px-5 py-4 space-y-1"
          style={{
            borderBottom: "1px solid #e2e4d8",
            background: "#f5f6f0",
          }}
        >
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.14em] m-0 inline-flex items-center gap-1.5"
            style={{ color: "#c2410c" }}
          >
            <Zap size={13} />
            {info.brandName || "Spark"} · Backup Shift Rescue
          </p>
          <h1 className="text-xl font-bold leading-snug m-0">
            {info.venue || "Activation Shift"}
          </h1>
          {info.baName ? (
            <p className="text-xs m-0" style={{ color: "#57534e" }}>
              Hi {info.baName} — 1-tap backup coverage link
            </p>
          ) : null}
        </div>

        <div className="p-5 space-y-4">
          <div
            className="rounded-xl p-3.5 space-y-2 text-sm"
            style={{ background: "#fafaf7", border: "1px solid #e7e5e4" }}
          >
            {info.shiftDate ? (
              <div className="flex items-center gap-2">
                <Calendar size={15} className="shrink-0" style={{ color: "#57534e" }} />
                <span className="font-semibold">{info.shiftDate}</span>
              </div>
            ) : null}
            {timeWindow ? (
              <div className="flex items-center gap-2">
                <Clock size={15} className="shrink-0" style={{ color: "#57534e" }} />
                <span>{timeWindow}</span>
              </div>
            ) : null}
            {info.address ? (
              <div className="flex items-start gap-2">
                <MapPin size={15} className="shrink-0 mt-0.5" style={{ color: "#57534e" }} />
                <span>{info.address}</span>
              </div>
            ) : null}
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-xl px-3.5 py-2.5 text-xs font-medium"
              style={{
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                color: "#9a3412",
              }}
            >
              {error}
            </div>
          ) : null}

          {isConfirmed ? (
            <div
              className="rounded-xl p-4 space-y-3"
              style={{
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                color: "#14532d",
              }}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 size={18} />
                <span>You&apos;re confirmed for this shift!</span>
              </div>
              <p className="text-xs m-0 leading-relaxed">
                {info.message ||
                  "Ignite Ops has been notified and you are officially booked. Use the button below when you arrive to clock in and file your recap."}
              </p>
              {info.checkinUrl ? (
                <a
                  href={info.checkinUrl}
                  className="w-full py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 no-underline"
                  style={{ background: "#14532d", color: "#ffffff" }}
                >
                  Open Shift Check-In
                  <ExternalLink size={14} />
                </a>
              ) : null}
            </div>
          ) : isCoveredByOther ? (
            <div
              className="rounded-xl p-4 space-y-2"
              style={{
                background: "#f5f5f4",
                border: "1px solid #d6d3d1",
                color: "#44403c",
              }}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <ShieldAlert size={17} />
                <span>Shift already covered</span>
              </div>
              <p className="text-xs m-0 leading-relaxed">
                {info.claimedByName
                  ? `${info.claimedByName} already claimed this shift — thank you for checking in so quickly!`
                  : "Another ambassador already claimed this shift — thank you for checking in so quickly!"}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={claiming}
                onClick={onClaim}
                className="w-full py-3.5 px-5 rounded-xl text-base font-bold cursor-pointer transition disabled:opacity-50"
                style={{ background: "#14160f", color: "#ffffff" }}
              >
                {claiming ? "Booking your shift…" : "Claim This Shift"}
              </button>
              <p className="text-[11px] text-center m-0" style={{ color: "#78716c" }}>
                First ambassador to tap claims the shift immediately. You&apos;ll get your check-in link right away.
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
};

export default function PublicRescueClaim() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<RescueShiftPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Invalid backup shift link.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`${apiOrigin()}/api/public/rescue/${encodeURIComponent(token)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as RescueShiftPayload;
        if (cancelled) return;
        if (!res.ok || !json.ok) {
          setError(
            json.error || "This backup shift link has expired or is no longer active.",
          );
          setInfo(null);
        } else {
          setInfo(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Could not reach Spark right now. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleClaim = useCallback(async () => {
    if (!token || claiming) return;
    setClaiming(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiOrigin()}/api/public/rescue/${encodeURIComponent(token)}/claim`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        },
      );
      const json = (await res.json().catch(() => ({}))) as RescueShiftPayload;
      if (res.status === 409 || json.alreadyCovered) {
        setInfo((prev) => ({
          ...(prev ?? { ok: false }),
          ...json,
          canClaim: false,
          alreadyCovered: true,
        }));
        setError(
          json.error ||
            "Another ambassador already claimed this shift — thank you for checking!",
        );
        return;
      }
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not claim this shift right now.");
        return;
      }
      setInfo(json);
    } catch {
      setError("Network error while claiming shift. Please tap again.");
    } finally {
      setClaiming(false);
    }
  }, [token, claiming]);

  if (loading) {
    return (
      <main
        className="min-h-[100dvh] flex items-start justify-center px-4 py-12"
        style={{ background: "#faf7f1", color: "#57534e" }}
      >
        <p className="text-sm">Loading shift details…</p>
      </main>
    );
  }

  if (!info) {
    return (
      <main
        className="min-h-[100dvh] flex items-start justify-center px-4 py-12"
        style={{ background: "#faf7f1", color: "#14160f" }}
      >
        <div
          className="w-full max-w-md rounded-2xl p-6 text-center space-y-2"
          style={{ background: "#ffffff", border: "1px solid #e2e4d8" }}
        >
          <ShieldAlert size={24} className="mx-auto" style={{ color: "#c2410c" }} />
          <h1 className="text-lg font-bold m-0">Backup shift link unavailable</h1>
          <p className="text-sm m-0" style={{ color: "#57534e" }}>
            {error || "This backup shift link has expired or is invalid."}
          </p>
        </div>
      </main>
    );
  }

  return (
    <RescueClaimCardView
      info={info}
      claiming={claiming}
      error={error}
      onClaim={() => void handleClaim()}
    />
  );
}
