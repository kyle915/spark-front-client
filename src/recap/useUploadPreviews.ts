import { useCallback, useEffect, useRef, useState } from "react";
import { recapDisplayUrl, recapFileUrl } from "@/utils/recapFileUrl";

/**
 * Pictures uploaded on this page, as this browser's own copies keyed by the
 * file key the upload returned. An upload answers with a key, not a link, so
 * this is what the page shows until the API has a link for the saved picture.
 */
export function useUploadPreviews(): {
  previews: Readonly<Record<string, string>>;
  rememberUpload: (key: string, file?: File) => void;
} {
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls = urlsRef;
    return () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current = [];
    };
  }, []);

  const rememberUpload = useCallback((key: string, file?: File) => {
    if (!key || !file) return;
    const url = URL.createObjectURL(file);
    urlsRef.current.push(url);
    setPreviews((prev) => ({ ...prev, [key]: url }));
  }, []);

  return { previews, rememberUpload };
}

/**
 * The picture an IMAGE field shows: the API's link for the saved picture, else
 * this browser's copy of a new upload, else a value that is itself a link.
 * Both are "" when all there is is a file key; the photo tile then says
 * "Photo unavailable".
 */
export function imageFieldSrc({
  value,
  savedValue,
  mediaUrl,
  previews,
}: {
  value: string;
  savedValue?: string | null;
  mediaUrl?: string | null;
  previews: Readonly<Record<string, string>>;
}): { displayUrl: string; rawUrl: string } {
  const known =
    mediaUrl && value === savedValue ? mediaUrl : previews[value];
  if (known) return { displayUrl: known, rawUrl: known };
  return { displayUrl: recapDisplayUrl(value), rawUrl: recapFileUrl(value) };
}
