import { Suspense, lazy, useState } from "react";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import {
  jumpOriginFromElement,
  type AskAiScope,
  type JumpOrigin,
} from "@/motion/opsMotion";

const loadAskAiModal = () => import("./AskAiModal");
const LazyAskAiModal = lazy(loadAskAiModal);

const triggerBtn: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

const ghostTriggerBtn: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

const AskAiButton: React.FC<{
  tenantId: string | null | undefined;
  tenantName?: string;
  className?: string;
  variant?: "lime" | "text" | "ghost";
  scope?: AskAiScope;
  recapId?: string | null;
  eventId?: string | null;
  subjectLabel?: string;
  label?: string;
  chat?: boolean;
}> = ({
  tenantId,
  tenantName,
  className,
  variant = "lime",
  scope = "tenant",
  recapId,
  eventId,
  subjectLabel,
  label,
  chat = false,
}) => {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<JumpOrigin | null>(null);

  if (!tenantId) return null;
  if (scope === "recap" && !recapId) return null;
  if (scope === "event" && !eventId) return null;
  const buttonLabel = label ?? "Ask Spark";

  const warmModal = () => {
    if (scope !== "tenant") {
      void loadAskAiModal().catch(() => {});
    }
  };

  return (
    <>
      <button
        type="button"
        onMouseEnter={warmModal}
        onFocus={warmModal}
        onClick={(e) => {
          // Tenant-level buttons hand off directly to the unified bottom-right Ask Spark pop-up.
          if (scope === "tenant") {
            dispatchOpenAskSpark({ tenantId });
            return;
          }
          setOrigin(jumpOriginFromElement(e.currentTarget));
          setOpen(true);
        }}
        className={
          variant === "text"
            ? `text-sm font-medium ${className ?? ""}`
            : `px-3.5 py-2 rounded-lg text-sm font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                className ?? ""
              }`
        }
        style={
          variant === "text"
            ? {
                background: "transparent",
                color: "var(--spark-text-secondary)",
                border: "none",
                padding: 0,
              }
            : variant === "ghost"
              ? ghostTriggerBtn
              : triggerBtn
        }
        title={
          chat
            ? "Open Ask Spark pop-up for your program"
            : "Open Ask Spark pop-up"
        }
      >
        {buttonLabel}
      </button>
      {open && scope !== "tenant" ? (
        <Suspense fallback={null}>
          <LazyAskAiModal
            tenantId={tenantId}
            tenantName={tenantName}
            scope={scope}
            recapId={recapId}
            eventId={eventId}
            subjectLabel={subjectLabel}
            origin={origin}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export default AskAiButton;
