import type {
  CampaignReportEventRow,
  CampaignReportPhoto,
  CampaignReportQuote,
} from "./CampaignReportView";

export function extractCampaignReportStates(
  events: ReadonlyArray<CampaignReportEventRow>,
): string[] {
  const seen = new Set<string>();
  for (const ev of events) {
    const st = (ev.state ?? "").trim().toUpperCase();
    if (st) seen.add(st);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export function filterCampaignReportEvents(
  events: ReadonlyArray<CampaignReportEventRow>,
  opts: { state: string; query: string },
): CampaignReportEventRow[] {
  const wantState = opts.state.trim().toUpperCase();
  const q = opts.query.trim().toLowerCase();
  if (!wantState && !q) return [...events];

  return events.filter((ev) => {
    if (wantState && (ev.state ?? "").trim().toUpperCase() !== wantState) {
      return false;
    }
    if (!q) return true;
    const hay = [ev.name, ev.locationName, ev.city, ev.state]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

export function filterCampaignReportPhotos(
  photos: ReadonlyArray<CampaignReportPhoto>,
  filteredEvents: ReadonlyArray<CampaignReportEventRow>,
  opts: { state: string; query: string },
): CampaignReportPhoto[] {
  const wantState = opts.state.trim().toUpperCase();
  const q = opts.query.trim().toLowerCase();
  if (!wantState && !q) return [...photos];

  const venueTokens = new Set<string>();
  for (const ev of filteredEvents) {
    for (const part of [ev.locationName, ev.name, ev.city]) {
      const clean = (part ?? "").trim().toLowerCase();
      if (clean.length >= 3) venueTokens.add(clean);
    }
  }

  return photos.filter((p) => {
    const cap = (p.caption ?? "").trim();
    if (!cap) return false;
    const lower = cap.toLowerCase();
    if (q && lower.includes(q)) return true;
    for (const tok of venueTokens) {
      if (lower.includes(tok)) return true;
    }
    if (wantState) {
      const stateRe = new RegExp(`\\b${wantState}\\b`, "i");
      if (stateRe.test(cap)) return true;
    }
    return false;
  });
}

export function filterCampaignReportHighlights(
  highlights: ReadonlyArray<CampaignReportQuote>,
  filteredEvents: ReadonlyArray<CampaignReportEventRow>,
  opts: { state: string; query: string },
): CampaignReportQuote[] {
  const wantState = opts.state.trim().toUpperCase();
  const q = opts.query.trim().toLowerCase();
  if (!wantState && !q) return [...highlights];

  const venueTokens = new Set<string>();
  for (const ev of filteredEvents) {
    for (const part of [ev.locationName, ev.name, ev.city]) {
      const clean = (part ?? "").trim().toLowerCase();
      if (clean.length >= 3) venueTokens.add(clean);
    }
  }

  return highlights.filter((h) => {
    const combined = `${h.text ?? ""} ${h.source ?? ""}`.toLowerCase();
    if (q && combined.includes(q)) return true;
    const src = (h.source ?? "").toLowerCase();
    for (const tok of venueTokens) {
      if (src.includes(tok)) return true;
    }
    if (wantState && h.source) {
      const stateRe = new RegExp(`\\b${wantState}\\b`, "i");
      if (stateRe.test(h.source)) return true;
    }
    return false;
  });
}
