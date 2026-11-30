import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/store/authStore";
import {
  emailGrantsIgniteAdmin,
  isClientPortalHost,
  roleGrantsSparkAdminToggle,
} from "@/hooks/sparkRoleAccess";

/**
 * Spark v2 role mode — admin (Ignite team) vs client (brand stakeholder).
 *
 * Persists to localStorage so reloads stick. Listens for changes from
 * other tabs and from the SparkTopbar toggle. The mode gates:
 *  - Sidebar items: clients see Dashboard / My Requests / My Recaps /
 *    Reports / Inbox; admins see everything.
 *  - Internal-only UI: notes panel, "Routes to RMM" detail, asset
 *    shipping, etc. all hidden in client mode.
 *  - Page CTAs: "Bulk upload" / "Log event" / "Auto-rules" hidden for
 *    clients; "+ Submit a request" is the only admin-y action they see.
 *
 * Auth-bound: non-Ignite users are forced into Client mode and cannot
 * toggle Admin. Ignite staff (@igniteproductions.co / Spark Admin /
 * legacy exact "admin") keep the preview toggle. Brand Client and
 * Brand Admin / brand_admin never grant the toggle.
 */

export type SparkRole = "admin" | "client";

const KEY = "@spark.role";

const readRole = (): SparkRole =>
  (localStorage.getItem(KEY) as SparkRole | null) ?? "admin";

export function useSparkRole(): {
  role: SparkRole;
  isAdmin: boolean;
  isClient: boolean;
  /** Ignite staff may preview Client mode; brand users may not toggle. */
  canToggleRole: boolean;
  setRole: (r: SparkRole) => void;
} {
  const user = useAuthStore((s) => s.user);
  const onClientPortal =
    typeof window !== "undefined" &&
    isClientPortalHost(window.location?.hostname);

  const canToggleRole = useMemo(() => {
    if (onClientPortal) return false;
    const email = user?.email ?? "";
    const roleName = user?.role?.name ?? "";
    if (emailGrantsIgniteAdmin(email)) return true;
    if (roleGrantsSparkAdminToggle(roleName)) return true;
    return false;
  }, [user, onClientPortal]);

  const [role, setRoleState] = useState<SparkRole>(() => {
    if (typeof window === "undefined") return "admin";
    if (isClientPortalHost(window.location?.hostname)) return "client";
    // Brand users always start (and stay) in client chrome.
    const u = useAuthStore.getState().user;
    const email = u?.email;
    if (email && !emailGrantsIgniteAdmin(email)) {
      const roleName = u?.role?.name ?? "";
      if (!roleGrantsSparkAdminToggle(roleName)) {
        return "client";
      }
    }
    return readRole();
  });

  useEffect(() => {
    // Only force Client chrome once we KNOW who is signed in. On a cold
    // load `user` is briefly null; forcing (and persisting) "client" in
    // that window flipped Ignite staff into Client view and left them
    // there. The forced value is never written to storage, so a staff
    // member's saved preference survives.
    if (!user) return;
    if (!canToggleRole && role !== "client") {
      setRoleState("client");
    }
  }, [user, canToggleRole, role]);

  useEffect(() => {
    const sync = () => {
      if (user && !canToggleRole) {
        setRoleState("client");
        return;
      }
      setRoleState(readRole());
    };
    window.addEventListener("spark:role-changed", sync);
    window.addEventListener("storage", (e) => {
      if (e.key === KEY) sync();
    });
    return () => {
      window.removeEventListener("spark:role-changed", sync);
    };
  }, [user, canToggleRole]);

  const setRole = (r: SparkRole) => {
    if (!canToggleRole && r !== "client") return;
    localStorage.setItem(KEY, r);
    setRoleState(r);
    window.dispatchEvent(new Event("spark:role-changed"));
  };

  const effective: SparkRole = onClientPortal
    ? "client"
    : !user || canToggleRole
      ? role
      : "client";

  return {
    role: effective,
    isAdmin: effective === "admin",
    isClient: effective === "client",
    canToggleRole,
    setRole,
  };
}

export default useSparkRole;
