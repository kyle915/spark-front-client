import RecapPhotoImg from "@/recap/RecapPhotoImg";

export type RecapLeadPhoto = {
  key: string;
  displayUrl: string;
  rawUrl?: string;
  alt: string;
};

const SHOWN = 5;

/**
 * The photos beside a recap under review: up to five, two to a row, with the
 * first one large when the count is odd. The last tile leads to the rest.
 */
export function RecapPhotoLead({
  photos,
  onOpen,
  onSeeAll,
}: {
  photos: readonly RecapLeadPhoto[];
  onOpen: (index: number) => void;
  onSeeAll: () => void;
}) {
  if (photos.length === 0) return null;
  const shown = photos.slice(0, SHOWN);
  const more = photos.length - shown.length;
  return (
    <div className="grid grid-cols-2 gap-2" data-no-print="">
      {shown.map((photo, i) => {
        const large = i === 0 && shown.length % 2 === 1;
        const leadsOn = more > 0 && i === shown.length - 1;
        return (
          <button
            key={photo.key}
            type="button"
            onClick={() => (leadsOn ? onSeeAll() : onOpen(i))}
            aria-label={
              leadsOn
                ? `See all ${photos.length} photos`
                : `Open photo ${i + 1} of ${photos.length}`
            }
            className={`relative block aspect-[4/3] overflow-hidden rounded-xl border-0 p-0 cursor-pointer ${
              large ? "col-span-2" : ""
            }`}
            style={{ background: "var(--spark-surface-2, rgba(20, 22, 15, 0.06))" }}
          >
            <RecapPhotoImg
              displayUrl={photo.displayUrl}
              rawUrl={photo.rawUrl}
              width={large ? 800 : 400}
              eager
              alt={photo.alt}
              className="w-full h-full"
            />
            {leadsOn ? (
              <span
                className="absolute inset-0 grid place-items-center text-base font-semibold"
                style={{ background: "rgba(10, 11, 13, 0.6)", color: "#ffffff" }}
              >
                +{more} more
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
