import React, { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { PageTransition } from "./PageTransition";
import SparkSidebar from "./SparkSidebar";
import SparkTopbar from "./SparkTopbar";
import SparkMobileDock from "./SparkMobileDock";
import ViewOnlyGate from "./ViewOnlyGate";
import AskSparkHost from "@/components/ai/AskSparkHost";
import UpdateBanner from "@/components/UpdateBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useInLayoutShell } from "./LayoutShellContext";
import { MobileNavProvider, useMobileNav } from "./MobileNavContext";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import { askAiSubjectFromTenant } from "@/components/ai/askAiSubjectName";
import { jumpOriginFromEvent, type JumpOrigin } from "@/motion/opsMotion";
import { applyAppearance, holdAppearance, readAppearance } from "@/theme/appearance";
import { useViewOnly } from "@/hooks/useViewOnly";

// Lazy-load heavy shell overlays so CommandPalette (JumpSearchQuery + 900L)
// and StoreSheet (vaul + SparkStoreProfile) stay out of the root App bundle
// until the user actually invokes ⌘K / Jump or clicks a store.
const LazyCommandPalette = lazy(() => import("./CommandPalette"));
const LazyStoreSheet = lazy(() => import("@/components/store/StoreSheet"));
const LazyBuyerProofPackSheet = lazy(
  () => import("@/components/pages/reports/BuyerProofPackSheet"),
);

function CommandPaletteHost() {
  const [activated, setActivated] = useState<{ origin: JumpOrigin | null } | null>(
    null,
  );

  useEffect(() => {
    if (activated) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActivated({ origin: jumpOriginFromEvent(e) });
      }
    };
    const onOpen = (e: Event) => {
      setActivated({ origin: jumpOriginFromEvent(e) });
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("spark:open-jump", onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("spark:open-jump", onOpen);
    };
  }, [activated]);

  if (!activated) return null;
  return (
    <Suspense fallback={null}>
      <LazyCommandPalette initialOpen initialOrigin={activated.origin} />
    </Suspense>
  );
}

function StoreSheetHost() {
  const hasTarget = useStoreSheetStore((s) => Boolean(s.target));
  const [mounted, setMounted] = useState(hasTarget);

  useEffect(() => {
    if (hasTarget) setMounted(true);
  }, [hasTarget]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <LazyStoreSheet />
    </Suspense>
  );
}

function BuyerPackHost() {
  const viewOnly = useViewOnly();
  const target = useBuyerPackStore((s) => s.target);
  const closeBuyerPack = useBuyerPackStore((s) => s.closeBuyerPack);
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const [mounted, setMounted] = useState(Boolean(target));

  useEffect(() => {
    if (target) setMounted(true);
  }, [target]);

  if (!mounted || viewOnly) return null;
  const resolvedTenantId =
    target?.tenantId !== undefined ? target.tenantId : (tenantId ? String(tenantId) : null);
  const resolvedBrandName =
    target?.brandName ||
    askAiSubjectFromTenant({
      name: null,
      requestUrlName: tenantMeta?.requestUrlName ?? tenantSlug,
    }) ||
    "Brand";

  return (
    <Suspense fallback={null}>
      <LazyBuyerProofPackSheet
        open={Boolean(target)}
        onOpenChange={(next) => {
          if (!next) closeBuyerPack();
        }}
        tenantId={resolvedTenantId}
        brandName={resolvedBrandName}
        initialRetailer={target?.retailer ?? ""}
        initialMarket={target?.market ?? ""}
        initialStartDate={target?.startDate}
        initialEndDate={target?.endDate}
        initialSkuFocus={target?.skuFocus}
        autoGenerate={Boolean(target?.autoGenerate)}
      />
    </Suspense>
  );
}

/**
 * Spark v2 layout shell. SparkSidebar + SparkTopbar render the wireframe
 * chrome. The legacy sidebar/topbar code is preserved in git history.
 *
 * Note: useTenantTheme is intentionally NOT called here. It was overriding
 * the spark-v2 theme tokens (e.g. lime primary) with per-tenant brand colors
 * (Liquid Death's blue). The admin shell should always be Spark v2 lime —
 * tenant-brand theming is for client-facing content panels, not the chrome.
 *
 * When AuthenticatedShell already mounts chrome (LayoutShellContext=true),
 * page-level `<Layout>` is a passthrough so nav does not remount sidebar /
 * topbar or restart chat polling.
 */

interface LayoutProps {
  children?: ReactNode;
}

function LayoutChromeInner({ children }: LayoutProps) {
  const location = useLocation();
  const tenantId = useAuthStore((s) => s.tenantId);
  const { open, setOpen } = useMobileNav();

  // Light mode applies only while the signed-in shell is on screen; public
  // pages and the ambassador check-in keep their own styling.
  useEffect(() => holdAppearance(), []);
  // Belt and braces: if anything cleared it while this shell is up, the next
  // page change puts it back.
  useEffect(() => {
    applyAppearance(readAppearance());
  }, [location.pathname]);

  return (
    <div className="spark-app-shell spark-scale flex min-h-[100dvh] md:h-[100dvh] md:overflow-hidden text-base-content spark-mesh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only fixed top-2 left-2 z-50 px-3 py-1.5 rounded-lg bg-spark-surface text-spark-text border border-spark-border text-xs font-semibold shadow-sm"
      >
        Skip to main content
      </a>
      <UpdateBanner />
      <CommandPaletteHost />
      <StoreSheetHost />
      <BuyerPackHost />
      <AskSparkHost />
      {open ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="spark-overlay-scrim !z-40 !p-0 md:!hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <SparkSidebar />

      <div className="spark-studio-frame flex flex-col flex-1 min-w-0">
        <SparkTopbar />

        <main
          id="main-content"
          tabIndex={-1}
          className="spark-main-scroll spark-scale spark-no-inner-focus-ring flex-1 bg-base-200 overflow-y-auto"
        >
          <PageTransition>
            <div className="min-h-full p-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:p-6 sm:pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-6 lg:p-9">
              <ViewOnlyGate>
                <ErrorBoundary key={`${location.pathname}:${tenantId ?? ""}`}>
                  {children || (
                    <h1 className="text-lg font-semibold">Dashboard</h1>
                  )}
                </ErrorBoundary>
              </ViewOnlyGate>
            </div>
          </PageTransition>
        </main>
      </div>
      <SparkMobileDock />
    </div>
  );
}

/** Actual sidebar + topbar chrome. Used by AuthenticatedShell and by Layout
 *  when not already inside a shell. */
export const LayoutChrome: React.FC<LayoutProps> = ({ children }) => (
  <MobileNavProvider>
    <LayoutChromeInner>{children}</LayoutChromeInner>
  </MobileNavProvider>
);

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const inShell = useInLayoutShell();
  if (inShell) {
    return <>{children}</>;
  }
  return <LayoutChrome>{children}</LayoutChrome>;
};

export default Layout;
