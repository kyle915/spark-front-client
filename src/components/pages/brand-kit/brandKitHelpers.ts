export interface BrandKitFaqDraft {
  question: string;
  answer: string;
}

export type BrandKitPrepKind = "pdf" | "link" | "image";

export interface BrandKitPrepLinkDraft {
  label: string;
  kind: BrandKitPrepKind | string;
  url: string;
  note?: string | null;
}

export interface BrandKitSnapshotLike {
  readonly targetMsrp?: string | null;
  readonly talkingPoints: string;
  readonly shopperFaqs: readonly {
    readonly question: string;
    readonly answer: string;
  }[];
  readonly prepLinks: readonly {
    readonly label: string;
    readonly kind: string;
    readonly url: string;
    readonly note?: string | null;
  }[];
}

export interface BrandKitProposalLike {
  readonly id: string;
  readonly uuid: string;
  readonly status: string;
  readonly proposedTalkingPoints?: string | null;
  readonly proposedShopperFaqs?:
    | readonly {
        readonly question: string;
        readonly answer: string;
      }[]
    | null;
  readonly proposedTargetMsrp?: string | null;
  readonly clearTargetMsrp: boolean;
  readonly proposedPrepLinks?:
    | readonly {
        readonly label: string;
        readonly kind: string;
        readonly url: string;
        readonly note?: string | null;
      }[]
    | null;
  readonly summaryNote: string;
}

export interface ProposalDiffRow {
  field: string;
  liveValue: string;
  proposedValue: string;
}

export const MAX_TALKING_POINTS_CHARS = 8000;
export const MAX_SHOPPER_FAQS = 25;
export const MAX_FAQ_QUESTION_CHARS = 240;
export const MAX_FAQ_ANSWER_CHARS = 600;
export const MAX_PREP_LINKS = 6;
export const MAX_PREP_URL_CHARS = 500;
export const MAX_SUMMARY_NOTE_CHARS = 500;

export function parseAndNormalizeMsrp(raw: string): string | null {
  const cleaned = raw.replace(/[$,\s]/g, "").trim();
  if (!cleaned) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 99999.99) return null;
  return num.toFixed(2);
}

export function validateTargetMsrp(
  raw: string,
  clear: boolean,
): string | null {
  const trimmed = raw.trim();
  if (clear && trimmed.length > 0) {
    return "Cannot both set a target MSRP and clear it.";
  }
  if (clear || !trimmed) return null;
  if (parseAndNormalizeMsrp(trimmed) === null) {
    return "Target MSRP must be a valid dollar amount between $0.00 and $99,999.99.";
  }
  return null;
}

export function isValidPrepUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (!url || url.length > MAX_PREP_URL_CHARS) return false;
  if (/[\s\\]/.test(url)) return false;
  for (let i = 0; i < url.length; i += 1) {
    const code = url.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  if (url.startsWith("/")) {
    return !url.startsWith("//") && !url.startsWith("/\\");
  }
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function validatePrepLinks(
  links: readonly BrandKitPrepLinkDraft[],
): string | null {
  if (links.length > MAX_PREP_LINKS) {
    return `You can attach up to ${MAX_PREP_LINKS} BA prep materials.`;
  }
  for (let i = 0; i < links.length; i += 1) {
    const item = links[i];
    const label = item.label.trim();
    const url = item.url.trim();
    const kind = item.kind.trim().toLowerCase();
    if (!label) {
      return `Prep link #${i + 1} needs a label.`;
    }
    if (!["pdf", "link", "image"].includes(kind)) {
      return `Prep link "${label}" must be a PDF, link, or image.`;
    }
    if (!isValidPrepUrl(url)) {
      return `Prep link "${label}" needs a valid http(s) or relative / URL (max ${MAX_PREP_URL_CHARS} characters, no spaces).`;
    }
  }
  return null;
}

export function validateShopperFaqs(
  faqs: readonly BrandKitFaqDraft[],
): string | null {
  if (faqs.length > MAX_SHOPPER_FAQS) {
    return `You can include up to ${MAX_SHOPPER_FAQS} shopper FAQs.`;
  }
  for (let i = 0; i < faqs.length; i += 1) {
    const q = faqs[i].question.trim();
    const a = faqs[i].answer.trim();
    if (!q || !a) {
      return `FAQ #${i + 1} requires both a question and an answer.`;
    }
    if (q.length > MAX_FAQ_QUESTION_CHARS) {
      return `FAQ #${i + 1} question must be ${MAX_FAQ_QUESTION_CHARS} characters or fewer.`;
    }
    if (a.length > MAX_FAQ_ANSWER_CHARS) {
      return `FAQ #${i + 1} answer must be ${MAX_FAQ_ANSWER_CHARS} characters or fewer.`;
    }
  }
  return null;
}

export function validateBrandKitProposalDraft(draft: {
  talkingPoints: string;
  targetMsrp: string;
  clearTargetMsrp: boolean;
  shopperFaqs: readonly BrandKitFaqDraft[];
  prepLinks: readonly BrandKitPrepLinkDraft[];
  summaryNote: string;
}): string | null {
  if (draft.talkingPoints.length > MAX_TALKING_POINTS_CHARS) {
    return `Talking points must be ${MAX_TALKING_POINTS_CHARS.toLocaleString("en-US")} characters or fewer.`;
  }
  if (draft.summaryNote.trim().length > MAX_SUMMARY_NOTE_CHARS) {
    return `Summary note must be ${MAX_SUMMARY_NOTE_CHARS} characters or fewer.`;
  }
  const msrpErr = validateTargetMsrp(draft.targetMsrp, draft.clearTargetMsrp);
  if (msrpErr) return msrpErr;
  const faqErr = validateShopperFaqs(draft.shopperFaqs);
  if (faqErr) return faqErr;
  const linkErr = validatePrepLinks(draft.prepLinks);
  if (linkErr) return linkErr;
  return null;
}

export function formatMsrpDisplay(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "Not set";
  return trimmed.startsWith("$") ? trimmed : `$${trimmed}`;
}

export function formatPrepKindLabel(kind: string): string {
  const k = kind.trim().toLowerCase();
  if (k === "pdf") return "PDF";
  if (k === "image") return "Image";
  return "Link";
}

function summarizeFaqs(
  faqs: readonly { readonly question: string; readonly answer: string }[],
): string {
  if (faqs.length === 0) return "None";
  const preview = faqs
    .slice(0, 2)
    .map((f) => f.question.trim())
    .filter(Boolean)
    .join(" · ");
  return faqs.length > 2
    ? `${faqs.length} FAQs (${preview} +${faqs.length - 2})`
    : `${faqs.length} FAQ${faqs.length === 1 ? "" : "s"} (${preview})`;
}

function summarizePrepLinks(
  links: readonly {
    readonly label: string;
    readonly kind: string;
    readonly url: string;
  }[],
): string {
  if (links.length === 0) return "None";
  const preview = links
    .slice(0, 2)
    .map((l) => `${l.label} (${formatPrepKindLabel(l.kind)})`)
    .join(", ");
  return links.length > 2
    ? `${links.length} materials (${preview} +${links.length - 2})`
    : preview;
}

export function buildProposalDiffSummary(
  kit: BrandKitSnapshotLike,
  proposal: BrandKitProposalLike,
): ProposalDiffRow[] {
  const rows: ProposalDiffRow[] = [];

  if (proposal.clearTargetMsrp) {
    rows.push({
      field: "Target MSRP",
      liveValue: formatMsrpDisplay(kit.targetMsrp),
      proposedValue: "Clear MSRP",
    });
  } else if (
    proposal.proposedTargetMsrp !== null &&
    proposal.proposedTargetMsrp !== undefined
  ) {
    const live = formatMsrpDisplay(kit.targetMsrp);
    const next = formatMsrpDisplay(proposal.proposedTargetMsrp);
    if (live !== next) {
      rows.push({
        field: "Target MSRP",
        liveValue: live,
        proposedValue: next,
      });
    }
  }

  if (
    proposal.proposedTalkingPoints !== null &&
    proposal.proposedTalkingPoints !== undefined &&
    proposal.proposedTalkingPoints.trim() !== kit.talkingPoints.trim()
  ) {
    rows.push({
      field: "Talking points",
      liveValue: kit.talkingPoints.trim() || "None",
      proposedValue: proposal.proposedTalkingPoints.trim() || "Cleared",
    });
  }

  if (
    proposal.proposedShopperFaqs !== null &&
    proposal.proposedShopperFaqs !== undefined
  ) {
    const liveJson = JSON.stringify(
      kit.shopperFaqs.map((f) => ({
        q: f.question.trim(),
        a: f.answer.trim(),
      })),
    );
    const nextJson = JSON.stringify(
      proposal.proposedShopperFaqs.map((f) => ({
        q: f.question.trim(),
        a: f.answer.trim(),
      })),
    );
    if (liveJson !== nextJson) {
      rows.push({
        field: "Shopper FAQs",
        liveValue: summarizeFaqs(kit.shopperFaqs),
        proposedValue: summarizeFaqs(proposal.proposedShopperFaqs),
      });
    }
  }

  if (
    proposal.proposedPrepLinks !== null &&
    proposal.proposedPrepLinks !== undefined
  ) {
    const liveJson = JSON.stringify(
      kit.prepLinks.map((l) => ({
        label: l.label.trim(),
        kind: l.kind.trim().toLowerCase(),
        url: l.url.trim(),
        note: (l.note ?? "").trim(),
      })),
    );
    const nextJson = JSON.stringify(
      proposal.proposedPrepLinks.map((l) => ({
        label: l.label.trim(),
        kind: l.kind.trim().toLowerCase(),
        url: l.url.trim(),
        note: (l.note ?? "").trim(),
      })),
    );
    if (liveJson !== nextJson) {
      rows.push({
        field: "BA Prep PDFs & Links",
        liveValue: summarizePrepLinks(kit.prepLinks),
        proposedValue: summarizePrepLinks(proposal.proposedPrepLinks),
      });
    }
  }

  return rows;
}
