import type { RecapQuickPeekItem } from "@/recap/RecapQuickPeekSheet";
import type { FieldPhotoFile } from "@/utils/fieldPhoto";

const PIN_STORAGE_PREFIX = "@spark.clientProof.pinnedUrls.v1/";

export function loadLocalPinnedUrls(
  tenantId: string,
  storage: Pick<Storage, "getItem"> | null | undefined = typeof localStorage !==
  "undefined"
    ? localStorage
    : null,
): Set<string> {
  if (!storage || !tenantId) return new Set();
  try {
    const raw = storage.getItem(`${PIN_STORAGE_PREFIX}${tenantId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function saveLocalPinnedUrls(
  tenantId: string,
  urls: ReadonlySet<string>,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof localStorage !==
  "undefined"
    ? localStorage
    : null,
): void {
  if (!storage || !tenantId) return;
  try {
    storage.setItem(
      `${PIN_STORAGE_PREFIX}${tenantId}`,
      JSON.stringify([...urls]),
    );
  } catch {
    // Ignore private-mode storage quota errors.
  }
}

/** The most cards in the row of recent photos, "See all" included. */
export const RECENT_PHOTO_CARDS = 12;

/** How many photos the row shows: one place is kept for "See all" when there are more. */
export const recentPhotoLimit = (recaps: number, total: number): number =>
  total > Math.min(recaps, RECENT_PHOTO_CARDS) ? RECENT_PHOTO_CARDS - 1 : RECENT_PHOTO_CARDS;

export interface ProofRecapMetrics {
  id?: string | null;
  name?: string | null;
  approved?: boolean | null;
  totalEngagements?: number | null;
  consumersSampled?: number | null;
  soldUnits?: number | null;
  customRecapFilesCount?: number | null;
  shareToken?: string | null;
  sharedAt?: string | null;
}

type GalleryPhoto = {
  url: string;
  category: string;
  recapUuid: string;
  store: string;
  state: string;
  eventDate: string;
  leadLast: boolean;
};

export type RecapPhotos = {
  uuid: string;
  store: string;
  state: string;
  eventDate: string;
  files: FieldPhotoFile[];
};

/** The gallery's photos, newest demo first, gathered under the recap each came from. */
export function photosByRecap(photos: readonly GalleryPhoto[]): RecapPhotos[] {
  const recaps = new Map<string, RecapPhotos>();
  for (const photo of photos) {
    let recap = recaps.get(photo.recapUuid);
    if (!recap) {
      recap = {
        uuid: photo.recapUuid,
        store: photo.store,
        state: photo.state,
        eventDate: photo.eventDate,
        files: [],
      };
      recaps.set(photo.recapUuid, recap);
    }
    recap.files.push({
      url: photo.url,
      displayUrl: photo.url,
      fileType: { name: "image" },
      fileRecapCategory: { name: photo.category },
      leadLast: photo.leadLast,
    });
  }
  return [...recaps.values()];
}

export function buildClientProofQuickPeekItem(
  frame: {
    recapId: string;
    uuid: string;
    url: string;
    retailerName: string;
    stateCode: string | null;
    rawDate: string;
    fileCount: number;
  },
  metrics?: ProofRecapMetrics | null,
): RecapQuickPeekItem {
  const sampled = metrics?.consumersSampled ?? null;
  const engaged = metrics?.totalEngagements ?? sampled;
  return {
    kind: "custom",
    id: metrics?.id || frame.recapId,
    uuid: frame.uuid,
    name: metrics?.name || frame.retailerName || "Field activation",
    date: frame.rawDate,
    retailerName: frame.retailerName || "—",
    stateCode: frame.stateCode,
    approved: metrics?.approved ?? true,
    approvalMeta: "Approved recap",
    heroImage: frame.url,
    fileCount: Math.max(frame.fileCount, metrics?.customRecapFilesCount ?? 1),
    engagements: engaged,
    consumersSampled: sampled,
    productsSold: metrics?.soldUnits ?? null,
    isDryDemo: false,
    peopleEngaged: engaged,
    cansSold: null,
    packsSold: null,
    accountSpendAmount: null,
    baName: "",
    isExternalBa: false,
    isThirdParty: false,
    excludeFromAggregates: false,
    sourceLabel: "",
    recapType: "retail",
    requestUuid: null,
    requestShortId: null,
    shareToken: metrics?.shareToken ?? null,
    sharedAt: metrics?.sharedAt ?? null,
    archivedAt: null,
  };
}
