export type PeopleTab = "people" | "routing" | "compliance";

export type PersonRow = {
  id: string;
  uuid: string;
  name: string;
  email: string;
  role: string;
  roleSlug: string;
  initials: string;
};

export const resolvePeopleTab = (
  raw: string | URLSearchParams | null | undefined,
): PeopleTab => {
  if (!raw) return "people";
  const value =
    typeof raw === "string"
      ? raw.startsWith("?") || raw.includes("=")
        ? new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw).get(
            "tab",
          ) ?? ""
        : raw
      : raw.get("tab") ?? "";
  const normalized = value.trim().toLowerCase();
  if (normalized === "routing" || normalized === "notifications") {
    return "routing";
  }
  if (normalized === "compliance" || normalized === "credentials") {
    return "compliance";
  }
  return "people";
};

export const parseRecapRecipientsList = (raw: string): string[] =>
  raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export const filterRmmCandidates = (
  rows: PersonRow[],
  query: string,
): PersonRow[] => {
  const q = query.toLowerCase().trim();
  if (!q) return rows;
  return rows.filter(
    (r) =>
      r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q),
  );
};
