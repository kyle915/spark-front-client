import { useEffect, useState } from "react";
import { tf, useFieldLocale } from "./fieldLocale";

interface BeforeInstallPromptEventLike extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "spark.checkin.installDismissed.v1";

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches)
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return /iphone|ipad|ipod/i.test(ua) && /safari/i.test(ua) && !/crios|fxios/i.test(ua);
}

export default function CheckinInstallBanner({ accent }: { accent: string }) {
  const [lang] = useFieldLocale();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEventLike | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (dismissed || isStandaloneMode()) return;
    if (isIosSafari()) {
      setIosHint(true);
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEventLike);
    };
    const onInstalled = () => {
      setDeferred(null);
      setDismissed(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [dismissed]);

  if (dismissed || (!deferred && !iosHint)) return null;

  const dismiss = () => {
    setDismissed(true);
    setDeferred(null);
    setIosHint(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const triggerInstall = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice?.outcome === "accepted") dismiss();
    } catch {
      dismiss();
    }
  };

  return (
    <div
      data-testid="checkin-install-banner"
      role="region"
      aria-label={tf(lang, "Add to Home Screen")}
      style={{
        borderRadius: "var(--spark-radius-control)",
        padding: "10px 12px",
        marginBottom: 12,
        background: "#ffffff",
        border: "1px solid rgba(23, 26, 28, 0.14)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        flexWrap: "wrap",
      }}
    >
      <div style={{ minWidth: 0, flex: "1 1 200px" }}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#171a1c" }}>
          {tf(lang, "Add to Home Screen")}
        </p>
        <p style={{ margin: "2px 0 0", fontSize: 12, color: "#5b6469", lineHeight: 1.35 }}>
          {iosHint
            ? tf(lang, 'On iPhone: tap Share then "Add to Home Screen".')
            : tf(lang, "Install Spark Check-In for instant 1-tap access & offline shifts.")}
        </p>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, shrink: 0 } as React.CSSProperties}>
        {deferred ? (
          <button
            type="button"
            onClick={() => void triggerInstall()}
            style={{
              padding: "7px 12px",
              borderRadius: "var(--spark-radius-control)",
              border: "none",
              background: accent || "#171a1c",
              color: "#171a1c",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {tf(lang, "Install")}
          </button>
        ) : null}
        <button
          type="button"
          onClick={dismiss}
          style={{
            padding: "7px 10px",
            borderRadius: "var(--spark-radius-control)",
            border: "1px solid rgba(23, 26, 28, 0.16)",
            background: "transparent",
            color: "#5b6469",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {tf(lang, "Dismiss")}
        </button>
      </div>
    </div>
  );
}
