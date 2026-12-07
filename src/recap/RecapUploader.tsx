import { useEffect, useRef, useState, type CSSProperties } from "react";
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { UploadUrlQuery } from "@/api/queries/UploadUrlQuery";
import type { UploadUrlQuery as UploadUrlQueryType } from "@/api/queries/__generated__/UploadUrlQuery.graphql";
import { useAlertStore } from "@/store/alertStore";
import { prepareImageForUpload } from "@/utils/compressImageForUpload";
import { PHOTO_CAP } from "@/components/pages/checkin/photoCap";
import {
  runRecapUploadBatch,
  safeRecapUploadFilename,
  type RecapUploadTask,
} from "./recapUploadRunner";

/**
 * Spark v2 — Recap photo / receipt uploader.
 *
 * Library picker first (multiple, no `capture`), camera second. Putting
 * `capture="environment"` on the only file input opens the camera on iOS
 * and blocks Camera Roll multi-select — same trap as walk-up check-in.
 * Accept stays `image/*` so iOS keeps the native multi-select gallery
 * (listing MIME types falls back to the Files app).
 *
 * Runs bounded 2-worker HEIC/downscale prep + 4-worker concurrent signed-URL
 * PUT uploads, and retains failed File handles for 1-click "Retry failed".
 */

type Props = {
  recapUuid: string;
  category?: "photo" | "receipt";
  onUploaded: (blobName: string, kind: "photo" | "receipt", file?: File) => void;
  label?: string;
};

type FileState = "uploading" | "done" | "failed";
type FileRow = {
  id: string;
  name: string;
  state: FileState;
  previewUrl: string | null;
  file: File;
  prepared: boolean;
};

const ACCEPT: Record<NonNullable<Props["category"]>, string> = {
  photo: "image/*",
  receipt: "image/*,application/pdf",
};

const VISUALLY_HIDDEN_FILE_INPUT: CSSProperties = {
  position: "fixed",
  left: -10000,
  top: -10000,
  width: 1,
  height: 1,
  opacity: 0,
  pointerEvents: "none",
};

export const RecapUploader: React.FC<Props> = ({
  recapUuid,
  category = "photo",
  onUploaded,
  label: labelOverride,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const libraryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<FileRow[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const previewsRef = useRef<string[]>([]);
  const seqRef = useRef(0);

  const revokePreviews = () => {
    for (const url of previewsRef.current) URL.revokeObjectURL(url);
    previewsRef.current = [];
  };
  useEffect(() => {
    const urls = previewsRef;
    return () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
    };
  }, []);

  const setRow = (
    id: string,
    patch: Partial<Pick<FileRow, "state" | "previewUrl" | "file" | "prepared">>,
  ) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const executeTasks = async (tasks: RecapUploadTask[]) => {
    if (tasks.length === 0) return;
    setBusy(true);
    const preparedFiles = new Map<string, File>(
      tasks.map((t) => [t.id, t.file]),
    );
    try {
      const { done, failed } = await runRecapUploadBatch(tasks, {
        prepConcurrency: 2,
        putConcurrency: 4,
        prepareFile: (file) => prepareImageForUpload(file),
        onPrepared: (id, preparedFile) => {
          preparedFiles.set(id, preparedFile);
          let previewUrl: string | null = null;
          if (preparedFile.type.startsWith("image/")) {
            previewUrl = URL.createObjectURL(preparedFile);
            previewsRef.current.push(previewUrl);
          }
          setRow(id, {
            file: preparedFile,
            prepared: true,
            ...(previewUrl ? { previewUrl } : {}),
          });
        },
        uploadPrepared: async (preparedFile, seq) => {
          const contentType = preparedFile.type || "application/octet-stream";
          const stamp = Date.now();
          const uniqueSeq = ++seqRef.current + seq;
          const prefix = category === "receipt" ? "recaps/receipts" : "recaps";
          const path = `${prefix}/${recapUuid}/${stamp}-${uniqueSeq}-${safeRecapUploadFilename(preparedFile.name)}`;
          const data = await fetchQuery<UploadUrlQueryType>(
            environment,
            UploadUrlQuery,
            { filePath: path, contentType },
          ).toPromise();
          const url = data?.getUploadUrl?.uploadUrl;
          const blobName = data?.getUploadUrl?.blobName ?? path;
          if (!url) throw new Error("No signed URL returned");
          const res = await fetch(url, {
            method: "PUT",
            headers: { "Content-Type": contentType },
            body: preparedFile,
          });
          if (!res.ok) throw new Error(`Upload failed (${res.status})`);
          return blobName;
        },
        onSucceeded: (id, blobName) => {
          onUploaded(blobName, category, preparedFiles.get(id));
          setRow(id, { state: "done" });
        },
        onFailed: (id) => {
          setRow(id, { state: "failed" });
        },
      });
      if (done > 0) {
        showAlert(`Added ${done} file${done === 1 ? "" : "s"}.`, "success");
      }
      if (failed > 0) {
        showAlert(
          `Failed ${failed} file${failed === 1 ? "" : "s"}. Use Retry failed to resend without re-selecting.`,
          "error",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  // Takes a plain File[] (NOT a live FileList). The caller snapshots
  // the FileList into an array before clearing the <input>, because
  // an <input type=file> FileList is LIVE — setting input.value=""
  // empties it.
  const upload = async (files: File[]) => {
    const batch: FileRow[] = files.slice(0, PHOTO_CAP).map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      name: file.name,
      state: "uploading" as const,
      previewUrl: null,
      file,
      prepared: false,
    }));
    revokePreviews();
    setRows(batch);
    await executeTasks(
      batch.map((item) => ({
        id: item.id,
        file: item.file,
        prepared: false,
      })),
    );
  };

  const retryFailed = async () => {
    if (busy) return;
    const failedRows = rows.filter((r) => r.state === "failed");
    if (failedRows.length === 0) return;
    const failedIds = new Set(failedRows.map((r) => r.id));
    setRows((prev) =>
      prev.map((r) => (failedIds.has(r.id) ? { ...r, state: "uploading" } : r)),
    );
    await executeTasks(
      failedRows.map((r) => ({
        id: r.id,
        file: r.file,
        prepared: r.prepared,
      })),
    );
  };

  const takeFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const picked = Array.from(list);
    void upload(picked);
  };

  const label =
    labelOverride ??
    (category === "receipt" ? "Upload from library" : "Upload from library");
  const cameraLabel =
    category === "receipt" ? "Take receipt photo" : "Take photo";
  const doneCount = rows.filter((r) => r.state === "done").length;
  const failedCount = rows.filter((r) => r.state === "failed").length;
  const totalCount = rows.length;

  return (
    <div className="space-y-2 min-w-64">
      {/* Library: multiple, no capture — iOS Camera Roll multi-select. */}
      <input
        ref={libraryRef}
        type="file"
        multiple
        accept={ACCEPT[category]}
        tabIndex={-1}
        aria-hidden="true"
        style={VISUALLY_HIDDEN_FILE_INPUT}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            const picked = Array.from(e.target.files);
            e.target.value = "";
            void upload(picked);
          }
        }}
      />
      {/* Camera: single shot with rear camera. Separate input so library stays gallery. */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden="true"
        style={VISUALLY_HIDDEN_FILE_INPUT}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            const picked = Array.from(e.target.files);
            e.target.value = "";
            void upload(picked);
          }
        }}
      />
      <button
        type="button"
        onClick={() => libraryRef.current?.click()}
        disabled={busy}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          takeFiles(e.dataTransfer.files);
        }}
        className={`recap-upload-library w-full rounded-xl px-4 py-5 text-sm font-semibold transition active:scale-[0.99]${
          dragOver ? " is-drag" : ""
        }${doneCount > 0 ? " is-filled" : ""}`}
        style={{ opacity: busy ? 0.7 : 1 }}
      >
        <span className="block">{busy ? "Uploading…" : label}</span>
        <span
          className={`recap-upload-meta mono text-[10px] mt-1 block${
            totalCount > 0 && doneCount === totalCount ? " is-complete" : ""
          }`}
        >
          {totalCount > 0
            ? doneCount === totalCount
              ? `${doneCount} uploaded`
              : `${doneCount}/${totalCount}`
            : `PHOTO LIBRARY · UP TO ${PHOTO_CAP}`}
        </span>
      </button>
      <button
        type="button"
        onClick={() => cameraRef.current?.click()}
        disabled={busy}
        className="recap-upload-camera w-full rounded-xl px-4 py-3 text-sm font-semibold transition active:scale-[0.99]"
        style={{ opacity: busy ? 0.7 : 1 }}
      >
        {cameraLabel}
      </button>
      {!busy && failedCount > 0 && (
        <button
          type="button"
          onClick={() => void retryFailed()}
          className="w-full rounded-xl px-4 py-2.5 text-xs font-semibold transition active:scale-[0.99] cursor-pointer"
          style={{
            background: "rgba(210, 72, 27, 0.08)",
            border: "1px solid rgba(210, 72, 27, 0.32)",
            color: "#a8340f",
          }}
        >
          Retry failed ({failedCount})
        </button>
      )}
      {rows.length > 0 && (
        <ul className="space-y-1">
          {rows.map((row) => (
            <li
              key={row.id}
              className="recap-upload-row flex items-center justify-between gap-3 text-xs"
              data-state={row.state}
            >
              {row.previewUrl ? (
                <img src={row.previewUrl} alt="" className="recap-upload-thumb" />
              ) : null}
              <span className="truncate flex-1">{row.name}</span>
              <span className="recap-upload-status shrink-0">
                {row.state === "done"
                  ? "✓ Uploaded"
                  : row.state === "failed"
                    ? "Failed"
                    : "Uploading"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default RecapUploader;
