/**
 * Client pages whose own data is filtered by the pinned territory. The
 * control is hidden everywhere else so it never looks like it changed a page
 * that ignores it. Exact paths: /plans/:uuid and /reports/client-recap do not
 * read the territory even though /plans and /reports do.
 */
const TERRITORY_PAGES: ReadonlySet<string> = new Set([
  "/client-dashboard",
  "/client",
  "/insights",
  "/inbox",
  "/today",
  "/upcoming",
  "/calendar",
  "/account-map",
  "/requests/list",
  "/my-approvals",
  "/plans",
  "/recaps/list",
  "/recap/list",
  "/photos",
  "/photo-wall",
  "/reports",
  "/reports/sku-scorecard",
  "/reports/rebates",
  "/field-sampling-report",
  "/shelf-voice",
  "/roi-pacing",
  "/retailer-pos",
  "/buyer-report",
  "/demo-costs",
  "/ai-connector",
]);

export function pageUsesTerritory(pathname: string): boolean {
  return TERRITORY_PAGES.has(pathname.replace(/\/+$/, ""));
}
