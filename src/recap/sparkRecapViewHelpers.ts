import { parseLocaleNumber } from "@/utils";
import { recapFileKind } from "@/utils/recapFileUrl";

export const RECAP_PINNED_IDS_QUERY = `
  query RecapPinnedPhotoIds {
    photoWall(pinnedOnly: true, first: 200, offset: 0) {
      photos {
        id
      }
    }
  }
`;

export const ISSUE_CHECKIN_CODE_MUTATION = `
  mutation IssueLegacyRecapRetakeCheckinCode($input: IssueCheckinCodeInput!) {
    issueCheckinCode(input: $input) {
      success
      code
      message
    }
  }
`;

export const fmtNum = (v: number | null | undefined) =>
  typeof v === "number" ? v.toLocaleString() : "—";

export const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

export const initials = (full: string) =>
  full
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

// Sentinel id prefix for "external BA" picks — when the worker isn't
// in Spark yet (sub-contractor, one-off helper, etc.). The save handler
// branches on this prefix to send `externalBaName` instead of
// `ambassadorId`. Kept as a string so the existing pickedBa state shape
// (id + name) doesn't have to fork into a discriminated union.
export const EXTERNAL_BA_ID_PREFIX = "external:";

export type SampleRow = { productId: string; quantity: string };

export type RecapReturnLocationState = {
  from?: unknown;
  fromLabel?: unknown;
};

export function inferReturnLabelFromPath(path: string): string | null {
  const pathname = path.split(/[?#]/)[0].toLowerCase();
  if (pathname.startsWith("/approvals")) return "Approvals";
  if (pathname.startsWith("/field-marketing") || pathname.startsWith("/plans")) {
    return "Plan";
  }
  if (
    pathname.startsWith("/store") ||
    pathname.startsWith("/stores") ||
    pathname.startsWith("/retailer")
  ) {
    return "Store";
  }
  if (pathname.startsWith("/event")) return "Event";
  if (pathname.startsWith("/request")) return "Request";
  if (pathname.startsWith("/today")) return "Today";
  if (pathname.startsWith("/live-board")) return "Live board";
  if (pathname.startsWith("/recaps")) return "Recaps";
  return null;
}

export function resolveInternalReturnPath(
  state: unknown,
): { href: string; label: string | null } | null {
  if (!state || typeof state !== "object") return null;
  const raw = state as RecapReturnLocationState;
  const from = typeof raw.from === "string" ? raw.from.trim() : "";
  if (!from || !from.startsWith("/") || from.startsWith("//")) return null;
  const rawLabel =
    typeof raw.fromLabel === "string"
      ? raw.fromLabel.replace(/^←\s*/, "").trim()
      : "";
  return {
    href: from,
    label: rawLabel || inferReturnLabelFromPath(from),
  };
}

export interface RecapFileLike {
  file?: string | null;
  displayUrl?: string | null;
  fileTypeId?: string | number | null;
  fileRecapCategoryId?: string | number | null;
  fileType?: {
    extension?: string | null;
    name?: string | null;
  } | null;
}

export function isVisibleImageRecapFile(f: RecapFileLike | null | undefined): boolean {
  const ext = (f?.fileType?.extension ?? "").toLowerCase();
  const typeName = (f?.fileType?.name ?? "").toLowerCase();
  if (ext.includes("pdf") || typeName === "pdf") return false;
  const rawKind = recapFileKind(f?.file);
  const displayKind = recapFileKind(f?.displayUrl);
  return (
    rawKind === "image" ||
    rawKind === "heic" ||
    displayKind === "image" ||
    displayKind === "heic"
  );
}

export function findExistingRecapPdf<T extends RecapFileLike>(
  files: ReadonlyArray<T | null | undefined>,
): T | undefined {
  return files.find((f): f is T => {
    if (!f) return false;
    const ext = (f.fileType?.extension ?? "").toLowerCase();
    const typeName = (f.fileType?.name ?? "").toLowerCase();
    const path = (f.file ?? "").toLowerCase();
    return ext.includes("pdf") || typeName === "pdf" || path.endsWith(".pdf");
  });
}

export function buildUpdateRecapFileInputs(
  files: ReadonlyArray<RecapFileLike | null | undefined>,
) {
  return files
    .map((f) => ({
      file: String(f?.file ?? ""),
      fileTypeId: f?.fileTypeId != null ? String(f.fileTypeId) : null,
      fileRecapCategoryId:
        f?.fileRecapCategoryId != null ? String(f.fileRecapCategoryId) : null,
    }))
    .filter((f) => f.file.length > 0);
}

export function buildUpdateRecapSampleInputs(
  sampleRows: ReadonlyArray<SampleRow>,
) {
  return sampleRows
    .map((r) => ({
      productId: r.productId,
      quantity: parseLocaleNumber(r.quantity),
    }))
    .filter(
      (r): r is { productId: string; quantity: number } =>
        Boolean(r.productId) && r.quantity != null,
    );
}

export function buildRecapBriefLines({
  displayTitle,
  eventName,
  eventDate,
  kpiTiles,
  photoCount,
  href,
}: {
  displayTitle: string | null | undefined;
  eventName: string | null | undefined;
  eventDate: string | null | undefined;
  kpiTiles: ReadonlyArray<{ label: string; value: number | null | undefined }>;
  photoCount: number;
  href: string | null | undefined;
}): string[] {
  return [
    displayTitle || eventName || "Field Recap",
    [eventName, eventDate].filter(Boolean).join(" · "),
    kpiTiles.length > 0
      ? kpiTiles.map((t) => `${t.label}: ${fmtNum(t.value)}`).join(" · ")
      : null,
    photoCount > 0 ? `Field photos: ${photoCount}` : null,
    href || null,
  ].filter((line): line is string => Boolean(line));
}
