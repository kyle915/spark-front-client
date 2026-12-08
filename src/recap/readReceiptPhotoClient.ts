import { commitMutation } from "react-relay";
import environment from "@/api/relay/environment";
import { ReadReceiptPhotoMutation } from "@/api/mutations/ReadReceiptPhotoMutation";
import type { ReadReceiptPhotoMutation as ReadReceiptPhotoMutationType } from "@/api/mutations/__generated__/ReadReceiptPhotoMutation.graphql";
import {
  blobToBase64,
  parseReceiptRead,
  RECEIPT_READ_TIMEOUT_MS,
  unavailableReceiptRead,
  type ReceiptReadResult,
} from "@/components/pages/checkin/receiptRead";

const MAX_UPLOAD_BYTES = 4_000_000;

/**
 * Run the authenticated `readReceiptPhoto` GraphQL mutation for an uploaded
 * receipt image on SparkRecapCreate. Never rejects: offline, slow, non-image,
 * or server-unavailable calls resolve cleanly to `unavailableReceiptRead()`.
 */
export async function readReceiptPhotoFile(args: {
  file: File;
  eventId?: string | null;
  blobName?: string | null;
  timeoutMs?: number;
}): Promise<ReceiptReadResult> {
  const { file, eventId, blobName, timeoutMs = RECEIPT_READ_TIMEOUT_MS } = args;
  const contentType = (file.type || "").toLowerCase();
  if (
    !contentType.startsWith("image/") ||
    file.size === 0 ||
    file.size > MAX_UPLOAD_BYTES
  ) {
    return unavailableReceiptRead();
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return unavailableReceiptRead();
  }

  let imageBase64: string;
  try {
    imageBase64 = await blobToBase64(file);
  } catch {
    return unavailableReceiptRead();
  }

  return new Promise<ReceiptReadResult>((resolve) => {
    let settled = false;
    const finish = (res: ReceiptReadResult) => {
      if (settled) return;
      settled = true;
      if (timer != null) clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => finish(unavailableReceiptRead()), timeoutMs);
    try {
      const disposable = commitMutation<ReadReceiptPhotoMutationType>(
        environment,
        {
          mutation: ReadReceiptPhotoMutation,
          variables: {
            input: {
              imageBase64,
              contentType: file.type || "image/jpeg",
              eventId: eventId || null,
              blobName: blobName || null,
            },
          },
          onCompleted: (res) => {
            finish(parseReceiptRead(res?.readReceiptPhoto));
          },
          onError: () => {
            finish(unavailableReceiptRead());
          },
        },
      );
      void disposable;
    } catch {
      finish(unavailableReceiptRead());
    }
  });
}
