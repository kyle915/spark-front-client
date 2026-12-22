import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useViewOnly } from "@/hooks/useViewOnly";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { VIEW_ONLY_LINK_CSS, viewOnlyPageKind } from "./viewOnlyPages";

/**
 * Sits around the page area. A view-only login that follows an old link to a
 * form, or to a page about the whole brand, gets a calm sentence instead of
 * something that cannot work. Every other login gets the page untouched.
 *
 * It sits outside the page's error boundary: on a device's first visit the
 * page can start loading before the answer arrives, and the sentence has to
 * replace whatever that page did in the meantime.
 */
export function ViewOnlyGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  if (!useViewOnly()) return <>{children}</>;
  const kind = viewOnlyPageKind(pathname);
  return (
    <>
      <style>{VIEW_ONLY_LINK_CSS}</style>
      {kind ? (
        <div data-testid="view-only-page">
          <SparkEmptyState
            title="Your login is view only."
            body={
              kind === "write"
                ? "You can see your events, recaps and photos, but not add or change them."
                : "This page covers the whole brand. Your login shows your own events, recaps and photos."
            }
            action={
              <Link to="/client-dashboard" className="spark-btn-ghost">
                Back to Home
              </Link>
            }
          />
        </div>
      ) : (
        children
      )}
    </>
  );
}

export default ViewOnlyGate;
