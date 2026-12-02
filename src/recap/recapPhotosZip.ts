export interface RecapPhotoZipEntry {
  url: string;
  name?: string | null;
}

function slugPart(raw: string | null | undefined, maxLen = 32): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen)
    .replace(/_+$/g, "");
}

export function buildRecapPhotosZipFilename(opts: {
  brand?: string | null;
  store?: string | null;
  date?: string | null;
  fallback?: string | null;
}): string {
  const parts = [
    slugPart(opts.brand, 28),
    slugPart(opts.store, 32),
    slugPart(opts.date?.slice(0, 10), 16),
  ].filter(Boolean);
  if (parts.length > 0) {
    return `${parts.join("_")}_photos.zip`;
  }
  const fb = slugPart(opts.fallback, 24) || "recap";
  return `${fb}_photos.zip`;
}

export function uniqueZipEntryName(
  rawUrlOrName: string,
  index: number,
  usedNames: Set<string>,
): string {
  const clean = (rawUrlOrName || "").split("?")[0]?.split("#")[0] ?? "";
  const lastSeg = clean.split("/").pop()?.trim() || `photo_${index + 1}`;
  const safeBase = lastSeg.replace(/[^a-zA-Z0-9._-]+/g, "_") || `photo_${index + 1}`;
  const withExt = /\.[a-z0-9]{2,5}$/i.test(safeBase)
    ? safeBase
    : `${safeBase}.jpg`;

  let candidate = withExt;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const dot = withExt.lastIndexOf(".");
    const stem = dot > 0 ? withExt.slice(0, dot) : withExt;
    const ext = dot > 0 ? withExt.slice(dot) : ".jpg";
    candidate = `${stem}_${suffix}${ext}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export async function downloadRecapPhotosZip(
  items: ReadonlyArray<RecapPhotoZipEntry>,
  zipFilename: string,
): Promise<number> {
  const subset = items.filter((i) => Boolean(i.url)).slice(0, 200);
  if (subset.length === 0) return 0;

  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const usedNames = new Set<string>();
  let added = 0;

  for (let i = 0; i < subset.length; i += 1) {
    const entry = subset[i]!;
    try {
      const resp = await fetch(entry.url);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const filename = uniqueZipEntryName(
        entry.name || entry.url,
        i,
        usedNames,
      );
      zip.file(filename, blob);
      added += 1;
    } catch {
      /* skip unreachable individual photo so the remaining photos still zip */
    }
  }

  if (added === 0) return 0;

  const out = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  const a = document.createElement("a");
  const downloadUrl = URL.createObjectURL(out);
  a.href = downloadUrl;
  a.download = zipFilename;
  a.click();
  URL.revokeObjectURL(downloadUrl);
  return added;
}
