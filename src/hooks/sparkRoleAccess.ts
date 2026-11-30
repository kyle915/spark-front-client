/**
 * Pure helpers for Ignite staff vs brand-client role gating.
 * Kept free of React / authStore so unit tests don't pull Relay.
 */

const IGNITE_EMAIL_RE = /@igniteproductions\.co$/i;

const CLIENT_PORTAL_HOSTS = new Set([
  "client.igniteproductions.co",
  "spark-new-client.web.app",
  "spark-new-client.firebaseapp.com",
]);

/** True when running on the dedicated Brand Client Portal origin. */
export function isClientPortalHost(
  hostname: string | null | undefined,
): boolean {
  const clean = (hostname ?? "").toString().trim().toLowerCase();
  return Boolean(clean && CLIENT_PORTAL_HOSTS.has(clean));
}

/** Mirrors API domain check used for Ignite staff preview (front only). */
export function emailGrantsIgniteAdmin(
  email: string | null | undefined,
): boolean {
  return Boolean(email && IGNITE_EMAIL_RE.test(email.trim()));
}

/**
 * True for platform staff roles that may use the Admin/Client dongle.
 * Accepts exact "Spark Admin" / "spark-admin" and the legacy People /
 * SparkTeam invite label "admin". Do not use substring "admin" — that
 * would unlock Brand Admin / brand_admin. RoleType exposes `name`.
 */
export function roleGrantsSparkAdminToggle(
  roleName: string | null | undefined,
): boolean {
  const name = (roleName ?? "").toString().trim().toLowerCase();
  return (
    name === "spark admin" ||
    name === "spark-admin" ||
    name === "admin"
  );
}

/**
 * Guard root/dashboard → /client-dashboard redirects so cold-boot sessions
 * never redirect while `user` is still null (before `fetchMe()` settles).
 */
export function shouldRedirectRootToClientDashboard(
  user: unknown,
  role: "admin" | "client",
  pathname: string,
): boolean {
  return Boolean(
    user &&
      role === "client" &&
      (pathname === "/" || pathname === "/dashboard"),
  );
}
