function cleanSlug(raw: string | null | undefined, maxLen = 32): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen)
    .replace(/_+$/g, "");
}

export function buildBulkRecapPdfFilename(opts: {
  brand?: string | null;
  count: number;
  dateIso?: string | null;
}): string {
  const safeCount = Math.max(1, Math.round(opts.count || 1));
  const brandPart = cleanSlug(opts.brand, 28);
  const countPart = safeCount === 1 ? "Recap" : `${safeCount}_Recaps`;
  const dayPart = cleanSlug(
    (opts.dateIso ?? new Date().toISOString()).slice(0, 10),
    12,
  );
  return [brandPart, countPart, dayPart].filter(Boolean).join("_") + ".pdf";
}

export function formatBulkDownloadPdfLabel(
  count: number,
  isGenerating: boolean,
): string {
  const safeCount = Math.max(0, Math.round(count || 0));
  if (isGenerating) {
    return `Generating PDF (${safeCount})…`;
  }
  return `⬇ Download PDF (${safeCount})`;
}

/**
 * Triggers a direct PDF download without getting swallowed by browser popup
 * blockers after an async GraphQL mutation. Falls back to opening a tab (or
 * same-tab navigation if popups are blocked) when cross-origin fetch isn't
 * permitted.
 */
export async function openOrDownloadRecapPdf(
  fileUrl: string,
  filename: string,
): Promise<"downloaded" | "opened"> {
  try {
    const res = await fetch(fileUrl);
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0) {
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = filename;
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
        return "downloaded";
      }
    }
  } catch {
    /* Fall through to window.open / location.assign when CORS blocks fetch */
  }

  const newTab = window.open(fileUrl, "_blank", "noopener,noreferrer");
  if (!newTab) {
    window.location.assign(fileUrl);
  }
  return "opened";
}
