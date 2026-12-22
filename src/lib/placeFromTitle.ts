/**
 * The place in a check-in link's event title, which is built as
 * "11/5/2026 - 1200 Main St, Austin, TX 78701 (Sunoco) · Retail Sampling".
 * Gives "Sunoco", or the street address when no store was named. Any other
 * text comes back trimmed and unchanged.
 */
export function placeFromTitle(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  const dated = /^\d{1,2}\/\d{1,2}\/\d{2,4}\s+-\s+(.+)$/.exec(text);
  if (!dated) return text;
  const place = dated[1].split(" · ")[0].trim();
  const named = /\(([^()]+)\)\s*$/.exec(place);
  return (named ? named[1] : place).trim() || text;
}
