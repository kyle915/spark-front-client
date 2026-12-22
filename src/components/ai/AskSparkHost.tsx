import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import useSparkRole from "@/hooks/useSparkRole";
import { ASK_SPARK_EVENT, type OpenAskSparkDetail } from "@/lib/askSparkEvent";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { routeAskSparkPrompts } from "./routeAskSparkPrompts";

// Lazy-load the heavy Ask Spark chat panels (react-markdown, remark/rehype,
// Chart.js via AiChartView) so they stay out of the root shell bundle until
// the user hovers or opens Ask Spark.
const loadBrandChatPanel = () => import("./BrandChatPanel");
const loadAskAiModal = () => import("./AskAiModal");

const BrandChatPanel = lazy(loadBrandChatPanel);
const AskAiModal = lazy(loadAskAiModal);

/**
 * Global Ask Spark pop-up host inside the authenticated layout shell.
 * Available to BOTH Brand Clients and Ignite Admins on every page, triggered
 * via the docked topbar Ask Spark ⌘J button, ⌘J / Ctrl+J, Jump (⌘K), the
 * mobile dock, StoreSheet, or any contextual Ask Spark trigger — with zero
 * bottom-right floating FAB occlusion over page cards.
 *
 * Once opened, the active panel stays mounted (hidden via CSS when minimized)
 * so toggling ⌘J preserves half-typed composer drafts, scroll position, and the
 * active thread without triggering redundant network-only reloads.
 */
export default function AskSparkHost() {
  const location = useLocation();
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const { isClient } = useSparkRole();
  const handoffTimerRef = useRef<number | null>(null);
  const [state, setState] = useState<{
    open: boolean;
    hasOpened: boolean;
    question?: string;
    questionSeq: number;
    overrideTenantId?: string;
  }>({ open: false, hasOpened: false, questionSeq: 0 });

  const warmPopup = useCallback(() => {
    void (isClient ? loadBrandChatPanel() : loadAskAiModal()).catch(() => {});
  }, [isClient]);

  // Clear any transient tenant override when the active workspace switches.
  useEffect(() => {
    setState((prev) =>
      prev.overrideTenantId ? { ...prev, overrideTenantId: undefined } : prev,
    );
  }, [tenantId]);

  const openPopup = useCallback(
    (detail: OpenAskSparkDetail = {}) => {
      warmPopup();
      const storeSheetOpen = Boolean(useStoreSheetStore.getState().target);
      if (storeSheetOpen) {
        useStoreSheetStore.getState().closeStoreSheet();
      }
      const otherDrawerClosing =
        storeSheetOpen ||
        (typeof document !== "undefined" &&
          Boolean(document.querySelector("[data-vaul-drawer]")));

      const openNow = () => {
        handoffTimerRef.current = null;
        setState((prev) => {
          const nextQuestion = detail.question?.trim() || undefined;
          const nextOverrideTenantId =
            detail.tenantId !== undefined ? detail.tenantId : prev.overrideTenantId;
          const hasExplicitQuestion = Boolean(nextQuestion);
          return {
            open: true,
            hasOpened: true,
            question: hasExplicitQuestion ? nextQuestion : prev.question,
            questionSeq: hasExplicitQuestion
              ? prev.questionSeq + 1
              : prev.questionSeq,
            overrideTenantId: nextOverrideTenantId,
          };
        });
      };

      if (handoffTimerRef.current != null) {
        window.clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = null;
      }

      // When handing off from an active/closing Vaul sheet (such as StoreSheet),
      // defer briefly so the prior sheet releases focus cleanly.
      if (otherDrawerClosing) {
        handoffTimerRef.current = window.setTimeout(openNow, 120);
      } else {
        openNow();
      }
    },
    [warmPopup],
  );

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<OpenAskSparkDetail>).detail ?? {};
      openPopup(detail);
    };
    window.addEventListener(ASK_SPARK_EVENT, onOpen);
    return () => {
      window.removeEventListener(ASK_SPARK_EVENT, onOpen);
      if (handoffTimerRef.current != null) {
        window.clearTimeout(handoffTimerRef.current);
        handoffTimerRef.current = null;
      }
    };
  }, [openPopup]);

  // Global ⌘J / Ctrl+J toggle for Ask Spark anywhere in the app (preserves state).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        warmPopup();
        setState((prev) => ({
          ...prev,
          open: !prev.open,
          hasOpened: true,
        }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [warmPopup]);

  const activeTenantId = state.overrideTenantId || tenantId;
  const routePrompts = routeAskSparkPrompts(location.pathname, isClient);
  const close = useCallback(
    () => setState((prev) => ({ ...prev, open: false })),
    [],
  );

  const shouldMountPanel = state.hasOpened && (Boolean(activeTenantId) || !isClient);

  return (
    <>
      <Suspense fallback={null}>
        {shouldMountPanel ? (
          isClient ? (
            <BrandChatPanel
              key="client-ask-spark"
              open={state.open}
              tenantId={activeTenantId!}
              initialQuestion={state.question}
              initialQuestionKey={state.questionSeq}
              routePrompts={routePrompts}
              onClose={close}
            />
          ) : (
            <AskAiModal
              key="admin-ask-spark"
              open={state.open}
              tenantId={activeTenantId || ""}
              tenantName={
                !activeTenantId
                  ? "All Brands · Ops"
                  : activeTenantId === tenantId
                    ? tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug)
                    : // Opened for another brand: the workspace name would be wrong.
                      undefined
              }
              scope="tenant"
              initialQuestion={state.question}
              initialQuestionKey={state.questionSeq}
              routePrompts={routePrompts}
              onClose={close}
            />
          )
        ) : null}
      </Suspense>
    </>
  );
}
