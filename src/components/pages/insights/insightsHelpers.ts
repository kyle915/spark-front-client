export function resolveInsightsRedirectTarget(isClient: boolean): {
  pathname: "/client-dashboard" | "/";
  hash: "performance";
} {
  return isClient
    ? { pathname: "/client-dashboard", hash: "performance" }
    : { pathname: "/", hash: "performance" };
}
