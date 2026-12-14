import React, { useState } from "react";
import { Link } from "react-router";
import { CalendarPlus, MapPin, Mail, X } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import { clientWelcomeStorageKey } from "@/components/pages/people/userActivationStatus";

export const ClientWelcomeBanner: React.FC<{
  brandName?: string | null;
  hasLiveProgram?: boolean;
}> = ({ brandName, hasLiveProgram = false }) => {
  const { isClient } = useSparkRole();
  const { user, tenantId } = useAuthStore();
  const storageKey = clientWelcomeStorageKey(
    user?.id ?? user?.email,
    tenantId,
  );

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });

  if (!isClient || dismissed || hasLiveProgram) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      /* ignore storage errors */
    }
  };

  const greetingName = user?.firstName?.trim();

  return (
    <section
      className="spark-card p-4 sm:p-5 space-y-3.5"
      aria-label="Workspace getting started"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p
            className="text-xs font-medium m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {brandName ? `Welcome to ${brandName}` : "Workspace getting started"}
          </p>
          <h2
            className="display text-lg font-semibold mt-0.5"
            style={{ letterSpacing: "-0.02em" }}
          >
            {greetingName
              ? `Glad you're here, ${greetingName}`
              : "Your field program at a glance"}
          </h2>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss welcome guide"
          title="Dismiss"
          className="rounded-[8px] p-1.5 transition spark-row-hover"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-2.5">
        <Link
          to="/requests/create"
          className="rounded-[8px] p-3 transition hov flex items-start gap-2.5"
          style={{
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <CalendarPlus
            size={16}
            strokeWidth={1.75}
            className="shrink-0 mt-0.5"
            style={{ color: "var(--spark-ok-ink)" }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold">New Request</p>
            <p
              className="text-xs mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Book store demos or event activations in seconds.
            </p>
          </div>
        </Link>

        <Link
          to="/account-map"
          className="rounded-[8px] p-3 transition hov flex items-start gap-2.5"
          style={{
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <MapPin
            size={16}
            strokeWidth={1.75}
            className="shrink-0 mt-0.5"
            style={{ color: "var(--spark-sky)" }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold">Account Map &amp; Recaps</p>
            <p
              className="text-xs mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Explore active doors, field photos, and results.
            </p>
          </div>
        </Link>

        <Link
          to="/email-preferences"
          className="rounded-[8px] p-3 transition hov flex items-start gap-2.5"
          style={{
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <Mail
            size={16}
            strokeWidth={1.75}
            className="shrink-0 mt-0.5"
            style={{ color: "var(--spark-warn-ink)" }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold">Weekly Digest &amp; Help</p>
            <p
              className="text-xs mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Tune email digests or reach Ignite from Help &amp; Support.
            </p>
          </div>
        </Link>
      </div>
    </section>
  );
};

export default ClientWelcomeBanner;
