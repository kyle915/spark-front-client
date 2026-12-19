/**
 * Tenant picker logos.
 *
 * Prefer the API `image` field when it is a usable avatar. Some tenants
 * have an image that is a wide black wordmark (Liquid Death) — it loads
 * but disappears at 20×20 on the dark sidebar. Those fall through to an
 * official mark.
 *
 * Official fallbacks are bundled under `public/brands/` (first-party static
 * assets — zero third-party CDN hotlinks) so CDN changes or rate limits never
 * break dashboards, PDFs, or pitch decks. We do not invent trademarks.
 * Initials are last resort.
 */

export type TenantLogoInput = {
  name?: string | null;
  requestUrlName?: string | null;
  tenantSlug?: string | null;
  /** API avatar. Prefer `logoUrl` when the schema grows it; today the field is `image`. */
  image?: string | null;
  logoUrl?: string | null;
};

/** API images that exist but do not read as a 20px mark on a dark chip. */
const UNUSABLE_API_IMAGE_MARKERS = [
  // Liquid Death wordmark: 1200×305, fill #151515 — invisible at 20px.
  "1768336651834_logo.svg",
  // Luckin USA header SVG: white wordmark on transparent — invisible on white plate.
  "logo2-9d412147.svg",
];

type OfficialFallback = {
  src: string;
  /** Plate behind the mark in header/chip variants. */
  plate?: "light" | "dark";
};

/**
 * Official marks keyed by a normalized name/slug.
 * Sources are documented next to each URL.
 */
const OFFICIAL_FALLBACKS: Record<string, OfficialFallback> = {
  // Liquid Death official skull mark (mirrored from Wikimedia Commons).
  liquiddeath: { src: "/brands/liquid-death-logo.svg" },
  ighnliquiddeath: { src: "/brands/liquid-death-logo.svg" },

  // Official Neutonic mark (mirrored from neutonic.com).
  neutonic: { src: "/brands/neutonic-logo.png" },

  // Official Stone House Bread mark (mirrored from stonehousebread.com).
  stonehousebread: { src: "/brands/stonehouse-bread-logo.png" },

  // Total Wireless official mark (mirrored from Wikimedia Commons).
  totalwireless: { src: "/brands/total-wireless-logo.png" },

  // Official Torch Hemp mark (mirrored from torchhemp.com).
  torchthc: { src: "/brands/torch-logo.png" },
  keeetorchthc: { src: "/brands/torch-logo.png" },
  torch: { src: "/brands/torch-logo.png" },

  // Official Sipli mark (mirrored from sipli.com).
  sipli: { src: "/brands/sipli-logo.png" },

  // Brew Dr. Kombucha mark (mirrored from Wikimedia Commons).
  brewdrkombucha: { src: "/brands/brew-dr-logo.png" },
  brewdr: { src: "/brands/brew-dr-logo.png" },

  // Luckin Coffee USA mark — white deer + wordmark on black (bundled).
  // The CDN SVG is white-on-transparent and vanishes on our white plate.
  luckincoffee: { src: "/brands/luckin-coffee-logo.png", plate: "dark" },
  luckin: { src: "/brands/luckin-coffee-logo.png", plate: "dark" },

  // Grubhub 2025 orange wordmark (mirrored from Wikimedia Commons).
  grubhub: { src: "/brands/grubhub-logo.svg" },
  grub: { src: "/brands/grubhub-logo.svg" },

  // Kalshi official wordmark (mirrored from Wikimedia Commons).
  kalshi: { src: "/brands/kalshi-logo.svg" },

  // Dude Wipes mark (mirrored from Wikimedia Commons).
  dudewipes: { src: "/brands/dude-wipes-logo.svg" },

  // Krispy Krunchy Chicken barn mark (mirrored from Wikipedia).
  krispykrunchychicken: { src: "/brands/krispy-krunchy-logo.jpg" },
  kkc: { src: "/brands/krispy-krunchy-logo.jpg" },

  // Claude starburst symbol (Anthropic, mirrored from Wikimedia Commons).
  anthropic: { src: "/brands/claude-ai-symbol.svg" },
  claude: { src: "/brands/claude-ai-symbol.svg" },

  // Resort Beverage has no official public mark we can hotlink without
  // inventing a trademark. Initials until tenant.image / logoUrl is set.
};

export function normalizeTenantKey(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function keysFor(input: TenantLogoInput): string[] {
  const raw = [input.name, input.requestUrlName, input.tenantSlug].filter(
    (v): v is string => Boolean(v && v.trim()),
  );
  const keys = new Set<string>();
  for (const value of raw) {
    const key = normalizeTenantKey(value);
    if (!key) continue;
    keys.add(key);
    if (key.startsWith("ighn") && key.length > 4) keys.add(key.slice(4));
    if (key.startsWith("keee") && key.length > 4) keys.add(key.slice(4));
  }
  return [...keys];
}

export function isUsableApiImage(image: string | null | undefined): boolean {
  const url = image?.trim() ?? "";
  if (!url) return false;
  return !UNUSABLE_API_IMAGE_MARKERS.some((marker) => url.includes(marker));
}

export function officialFallbackEntry(
  input: TenantLogoInput,
): OfficialFallback | null {
  for (const key of keysFor(input)) {
    const entry = OFFICIAL_FALLBACKS[key];
    if (entry) return entry;
  }
  return null;
}

export function officialFallbackSrc(input: TenantLogoInput): string | null {
  return officialFallbackEntry(input)?.src ?? null;
}

/** Plate color when the official fallback (not a tenant API image) is shown. */
export function officialFallbackPlate(
  input: TenantLogoInput,
): "light" | "dark" {
  return officialFallbackEntry(input)?.plate ?? "light";
}

/** Tenants whose API image is a white mark on transparent. */
const LIGHT_API_MARKS = new Set(["alcoholarmor"]);

export function tenantLogoPlate(
  input: TenantLogoInput,
  usingOfficialFallback: boolean,
): "light" | "dark" {
  if (usingOfficialFallback) return officialFallbackPlate(input);
  return keysFor(input).some((key) => LIGHT_API_MARKS.has(key)) ? "dark" : "light";
}

/** Ordered sources to try: usable API image, then official fallback. */
export function tenantLogoCandidates(input: TenantLogoInput): string[] {
  const out: string[] = [];
  const api = (input.logoUrl ?? input.image)?.trim() ?? "";
  if (isUsableApiImage(api)) out.push(api);
  const fallback = officialFallbackSrc(input);
  if (fallback && !out.includes(fallback)) out.push(fallback);
  return out;
}

export function tenantInitials(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "—";
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

/** Quiet header fallback when no logo exists — not a shouting chip. */
export function shortTenantName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "Brand";
  if (trimmed.length <= 22) return trimmed;
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const two = `${words[0]} ${words[1]}`;
    return two.length <= 22 ? two : words[0].slice(0, 22);
  }
  return trimmed.slice(0, 22);
}
