import { PhotoLightbox } from "@/shared/PhotoLightbox";

export type ImagePreviewItem = {
  name: string;
  file: string;
  rawFile?: string | null;
  caption?: string | null;
  section?: string | null;
  store?: string | null;
  date?: string | null;
};

function buildHumanCaption(item: ImagePreviewItem): string | undefined {
  const explicit = (item.caption ?? "").trim();
  if (explicit) return explicit;
  const parts = [item.section, item.store, item.date]
    .map((part) => (part ?? "").trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function ImagePreviewModal({
  image,
  images,
  index = 0,
  onClose,
  onNext,
  onPrev,
  onIndex,
}: {
  image: ImagePreviewItem;
  images?: ReadonlyArray<ImagePreviewItem>;
  index?: number;
  onClose: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  onIndex?: (next: number) => void;
}) {
  const photos = (images && images.length > 0 ? images : [image]).map((item) => ({
    name: item.name,
    caption: buildHumanCaption(item),
    url: item.file,
    rawUrl: item.rawFile ?? undefined,
  }));
  const current = Math.min(Math.max(index, 0), photos.length - 1);

  return (
    <PhotoLightbox
      photos={photos}
      index={current}
      loop={photos.length > 1}
      onClose={onClose}
      onStep={(next) => {
        if (onIndex) {
          onIndex(next);
          return;
        }
        if (next > current) onNext?.();
        else onPrev?.();
      }}
    />
  );
}
