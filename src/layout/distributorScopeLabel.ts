export function formatDistributorScopeLabel(names: readonly string[]): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (clean.length === 0) return "Distributor View";
  if (clean.length === 1) return `Distributor View · ${clean[0]}`;
  return `Distributor View · ${clean[0]} +${clean.length - 1}`;
}
