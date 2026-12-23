import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { UploadUrlQuery } from "@/api/queries/UploadUrlQuery";
import type { UploadUrlQuery as UploadUrlQueryType } from "@/api/queries/__generated__/UploadUrlQuery.graphql";
import { TrainingAssetDownloadUrlQuery } from "@/api/queries/BrandTrainingStudioQueries";
import type { BrandTrainingStudioQueriesDownloadUrlQuery as DownloadUrlQueryType } from "@/api/queries/__generated__/BrandTrainingStudioQueriesDownloadUrlQuery.graphql";
import { isLastingMediaLink } from "@/utils/mediaLink";

export type UploadedBrandAsset = {
  url: string;
  blobName: string;
  inferredKind: "pdf" | "video" | "image" | "link";
  filename: string;
};

function safeFilename(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
}

function inferKind(file: File): "pdf" | "video" | "image" | "link" {
  const ct = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (ct === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (ct.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/.test(name)) return "video";
  if (ct.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|heic|heif)$/.test(name)) {
    return "image";
  }
  return "link";
}

/**
 * Upload a brand training or prep asset (PDF, image, video) with Spark's signed
 * upload URL flow, then ask `getDownloadUrl` for the link that gets saved.
 *
 * The caller saves that link and people open it weeks later, so it must be one
 * that never ends. The API gives those for files under `products/`; files under
 * `training-assets/` can get a link that stops after a day. The save endpoints
 * take a web address but not a bare file key, so the key cannot be saved.
 */
export async function uploadBrandAsset(
  file: File,
  tenantId: string,
): Promise<UploadedBrandAsset> {
  if (file.size > 50 * 1024 * 1024) {
    throw new Error("File is too large (max 50 MB). For long videos, paste a YouTube or Vimeo link.");
  }
  const contentType = file.type || "application/octet-stream";
  // The API keeps one folder under the prefix, 40 characters at most.
  const scope = String(tenantId || "brand").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 31) || "brand";
  const path = `products/training-${scope}/${Date.now()}-${safeFilename(file.name)}`;

  const upData = await fetchQuery<UploadUrlQueryType>(environment, UploadUrlQuery, {
    filePath: path,
    contentType,
  }).toPromise();

  const uploadUrl = upData?.getUploadUrl?.uploadUrl;
  const blobName = upData?.getUploadUrl?.blobName ?? path;
  if (!uploadUrl) {
    throw new Error("Could not get an upload URL. Try again.");
  }

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Upload failed (${putRes.status}).`);
  }

  const dlData = await fetchQuery<DownloadUrlQueryType>(
    environment,
    TrainingAssetDownloadUrlQuery,
    { filePath: blobName },
  ).toPromise();

  const url = dlData?.getDownloadUrl;
  if (!url || !isLastingMediaLink(url)) {
    throw new Error("The file uploaded, but Spark could not make a lasting link for it. Try again, or paste a link instead.");
  }

  return {
    url,
    blobName,
    inferredKind: inferKind(file),
    filename: file.name,
  };
}
