import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  type Location,
} from "react-router";
import { useAuthStore } from "@store/authStore";
import type { ReactNode } from "react";
import Login from "@/auth/Login";
import PrivateRoute from "@routes/PrivateRoute";
import { appRoutes, prefetchHotRoutes } from "@/routes/AppRoutes";
import { AppShellSkeleton, RouteContentSkeleton } from "@/layout/PageSkeletons";
import { LayoutShellContext } from "@/layout/LayoutShellContext";
import {
  canStartViewTransition,
  hubRootSegment,
  isHubSwitch,
  swallowViewTransitionAbort,
  type DocumentWithViewTransition,
  type ViewTransitionHandle,
} from "@/layout/routeViewTransition";
import environment, { useWorkspaceEpoch } from "@/api/relay/environment";
import useSparkRole from "@/hooks/useSparkRole";
import { endFirstPaintAppearance } from "@/theme/appearance";

// Lazy-load the signed-in chrome + auth gates so public field Check-In,
// shared Buyer Proof Packs, shared Recaps, and /login never download the
// private sidebar/topbar/legal-gate bundle.
const LazyLayoutChrome = lazy(() =>
  import("@/layout/Layout").then((m) => ({ default: m.LayoutChrome })),
);
const LazyLegalGate = lazy(() =>
  import("@/legal/acceptance/LegalGate").then((m) => ({
    default: m.LegalGate,
  })),
);
const LazyTenantRoute = lazy(() => import("@/layout/TenantGuard"));
const LazyGoogleCalendarCallback = lazy(
  () => import("@/auth/GoogleCalendarCallback"),
);
const LazyVerifyAccount = lazy(() => import("@/auth/VerifyAccount"));
const LazySparkNotFound = lazy(() => import("@/layout/SparkNotFound"));

const rootPath = "/";

const RouteFallback = () => <AppShellSkeleton />;

/**
 * Idle-warm tracker / recaps / role-appropriate Relay data once tenant is known.
 * Dynamically imports `prefetchHotRelayData` inside an idle callback so 6 large
 * Relay GraphQL ASTs stay out of the cold-boot entry chunk.
 */
const HotRelayPrefetch = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const { isClient } = useSparkRole();
  useEffect(() => {
    prefetchHotRoutes({ isClient });
  }, [isClient]);
  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    let idleId: number | null = null;
    let timerId: ReturnType<typeof globalThis.setTimeout> | null = null;
    const warm = () => {
      if (cancelled) return;
      void import("@/lib/prefetchHotRelayData")
        .then((m) => {
          if (!cancelled) {
            m.prefetchHotRelayData(environment, tenantId, { isClient });
          }
        })
        .catch(() => {});
    };
    const schedule = () => {
      if (cancelled) return;
      if (typeof window !== "undefined" && "requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(warm, { timeout: 5000 });
      } else {
        timerId = globalThis.setTimeout(warm, 2500);
      }
    };
    // Wait until initial document resources finish loading so background
    // warmup never competes with the active route's critical queries.
    if (typeof document !== "undefined" && document.readyState !== "complete") {
      window.addEventListener("load", schedule, { once: true });
      return () => {
        cancelled = true;
        window.removeEventListener("load", schedule);
        if (idleId !== null && typeof window !== "undefined") {
          window.cancelIdleCallback?.(idleId);
        }
        if (timerId !== null) globalThis.clearTimeout(timerId);
      };
    }
    schedule();
    return () => {
      cancelled = true;
      if (idleId !== null && typeof window !== "undefined") {
        window.cancelIdleCallback?.(idleId);
      }
      if (timerId !== null) globalThis.clearTimeout(timerId);
    };
  }, [tenantId, isClient]);
  return null;
};

/**
 * Persistent chrome for every private route. LayoutShellContext tells
 * page-level `<Layout>` to passthrough so sidebar / topbar / chat
 * polling survive client-side navigations, while `.spark-route-stage`
 * scopes the 140ms View Transition cross-fade strictly to the content pane.
 */
const AuthenticatedShell = () => {
  const workspaceEpoch = useWorkspaceEpoch();
  const location = useLocation();
  return (
    <LayoutShellContext.Provider value={true}>
      <HotRelayPrefetch />
      <LazyLayoutChrome>
        <div
          className="spark-route-stage"
          data-hub={hubRootSegment(location.pathname)}
        >
          <Suspense key={workspaceEpoch} fallback={<RouteContentSkeleton />}>
            <Outlet />
          </Suspense>
        </div>
      </LazyLayoutChrome>
    </LayoutShellContext.Provider>
  );
};

/**
 * Progressive, prefers-reduced-motion-safe 140ms View Transition wrapper
 * around `<Routes>` inside `<BrowserRouter>`. Only cross-hub switches run
 * `document.startViewTransition`; sub-tab switches, open drawers, reduced
 * motion, and non-VT browsers commit immediately without extra frames.
 */
const HubViewTransitionRoutes = ({ children }: { children: ReactNode }) => {
  const liveLocation = useLocation();
  const [renderedLocation, setRenderedLocation] = useState<Location>(liveLocation);
  const activeVtRef = useRef<ViewTransitionHandle | null>(null);
  const pendingPathnameRef = useRef<string | null>(null);
  const latestLocationRef = useRef<Location>(liveLocation);
  latestLocationRef.current = liveLocation;

  const vtEligible =
    renderedLocation.key !== liveLocation.key &&
    renderedLocation.pathname !== liveLocation.pathname &&
    liveLocation.pathname !== "/login" &&
    isHubSwitch(renderedLocation.pathname, liveLocation.pathname) &&
    canStartViewTransition();

  const effectiveLocation = vtEligible ? renderedLocation : liveLocation;

  useLayoutEffect(() => {
    if (renderedLocation.key === liveLocation.key) return;
    if (!vtEligible) {
      pendingPathnameRef.current = null;
      setRenderedLocation(liveLocation);
      return;
    }
    if (
      activeVtRef.current &&
      pendingPathnameRef.current === liveLocation.pathname
    ) {
      return;
    }
    const doc = document as unknown as DocumentWithViewTransition;
    activeVtRef.current?.skipTransition?.();
    try {
      pendingPathnameRef.current = liveLocation.pathname;
      const handle = doc.startViewTransition?.(() => {
        flushSync(() => {
          setRenderedLocation(latestLocationRef.current);
        });
      });
      activeVtRef.current = handle ?? null;
      swallowViewTransitionAbort(handle);
      if (handle?.finished) {
        void handle.finished
          .catch(() => {
            /* aborted or superseded transition */
          })
          .finally(() => {
            if (activeVtRef.current === handle) {
              activeVtRef.current = null;
              pendingPathnameRef.current = null;
            }
          });
      } else {
        activeVtRef.current = null;
        pendingPathnameRef.current = null;
      }
    } catch {
      pendingPathnameRef.current = null;
      setRenderedLocation(liveLocation);
    }
  }, [liveLocation, renderedLocation.key, vtEligible]);

  return <Routes location={effectiveLocation}>{children}</Routes>;
};

const AppRouter = () => {
  const publicRoutes = appRoutes.filter((r) => r.isPublic);
  const privateRoutes = appRoutes.filter((r) => !r.isPublic);

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <HubViewTransitionRoutes>
          <Route
            path="/login"
            element={
              <AuthRoute>
                <PublicPage>
                  <Login />
                </PublicPage>
              </AuthRoute>
            }
          />
          <Route
            path="/auth/google-calendar/callback"
            // Only a loading mark on the way back to Settings, so it keeps the
            // look the page opened in.
            element={<LazyGoogleCalendarCallback />}
          />
          <Route
            path="/verify-account"
            element={
              <PublicPage>
                <LazyVerifyAccount />
              </PublicPage>
            }
          />
          {publicRoutes.map((props, key) => (
            <Route
              key={`public-${key}`}
              path={props.path}
              element={<PublicPage>{props.component}</PublicPage>}
            />
          ))}
          <Route
            element={
              <PrivateRoute
                component={
                  // Its own boundary, so PrivateRoute is on screen, holding the
                  // appearance, while the first parts of the app download.
                  <Suspense fallback={<RouteFallback />}>
                    <LazyLegalGate>
                      <LazyTenantRoute component={<AuthenticatedShell />} />
                    </LazyLegalGate>
                  </Suspense>
                }
              />
            }
          >
            {privateRoutes.map((props, key) => (
              <Route
                key={`private-${key}`}
                path={props.path}
                element={props.component}
              />
            ))}
            <Route path="*" element={<LazySparkNotFound />} />
          </Route>
        </HubViewTransitionRoutes>
      </Suspense>
    </BrowserRouter>
  );
};

/** A page outside the signed-in app keeps its own look once it arrives. */
const PublicPage = ({ children }: { children: ReactNode }) => {
  useLayoutEffect(endFirstPaintAppearance, []);
  return children;
};

const AuthRoute = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();

  return isAuthenticated ? (
    <Navigate to={rootPath} state={{ from: location }} />
  ) : (
    children
  );
};

export default AppRouter;
