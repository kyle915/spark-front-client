import { UploadCloud, X } from "lucide-react";
import React, { useRef, useState } from "react";

interface ImageUploadProps {
  onImageSelected: (file: File | null) => void;
  showHelperText?: boolean;
  onError?: (error: string) => void;
  currentImage?: string | null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

const ImageUpload: React.FC<ImageUploadProps> = ({
  onImageSelected,
  onError,
  currentImage,
  showHelperText = true,
}) => {
  const [preview, setPreview] = useState<string | null>(currentImage || null);
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    name: string;
    size: number;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateFile = (file: File): string | null => {
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    const maxSize = 5 * 1024 * 1024; // 5MB

    if (!validTypes.includes(file.type)) {
      return "Please select a valid image file (JPEG, PNG, or WebP)";
    }

    if (file.size > maxSize) {
      return "Image size must be less than 5MB";
    }

    return null;
  };

  const applyFile = (file: File) => {
    const validationError = validateFile(file);
    if (validationError) {
      onError?.(validationError);
      return;
    }

    setSelectedFileMeta({ name: file.name, size: file.size });
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);

    onImageSelected(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    applyFile(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    applyFile(file);
  };

  const handleRemove = () => {
    setPreview(null);
    setSelectedFileMeta(null);
    onImageSelected(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="w-full">
      {showHelperText ? (
        <label className="block mb-1.5">
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Product Image (Optional)
          </span>
        </label>
      ) : null}

      <div
        className="relative p-6 transition-colors"
        style={{
          background: dragActive
            ? "rgba(var(--spark-ink-rgb), 0.06)"
            : "var(--spark-surface-2)",
          border: dragActive
            ? "1.5px dashed var(--spark-text)"
            : "1.5px dashed var(--spark-border)",
          borderRadius: "var(--spark-radius-card, 12px)",
        }}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        {preview ? (
          <div className="space-y-3">
            <div className="relative flex items-center justify-center">
              <img
                src={preview}
                alt="Product preview"
                className="max-h-64 mx-auto object-contain"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              />
              <button
                type="button"
                onClick={handleRemove}
                aria-label="Remove image"
                className="spark-btn-ghost !p-1.5 absolute top-2 right-2"
                style={{
                  background: "var(--spark-surface)",
                  color: "var(--spark-text)",
                }}
              >
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-spark-hairline">
              {selectedFileMeta ? (
                <span
                  className="inline-flex items-center gap-2 px-2.5 py-1 text-xs max-w-full"
                  style={{
                    borderRadius: "var(--spark-radius-control, 8px)",
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <span className="truncate font-medium max-w-[220px]">
                    {selectedFileMeta.name}
                  </span>
                  <span
                    className="tab-num shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {formatFileSize(selectedFileMeta.size)}
                  </span>
                </span>
              ) : (
                <span
                  className="text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Current product image
                </span>
              )}

              <button
                type="button"
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-semibold"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadCloud size={13} strokeWidth={1.75} aria-hidden="true" />
                Replace
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center py-2">
            <div
              className="w-11 h-11 flex items-center justify-center mb-3"
              style={{
                borderRadius: "var(--spark-radius-control, 8px)",
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
            >
              <UploadCloud size={20} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <button
              type="button"
              className="spark-btn-primary !py-1.5 !px-3.5 !text-xs"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadCloud size={14} strokeWidth={1.75} aria-hidden="true" />
              Select Image
            </button>
            <p
              className="mt-2.5 text-xs"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              or drag and drop here
            </p>
            <p
              className="mt-0.5 text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              PNG, JPG, or WebP up to 5 MB
            </p>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
        />
      </div>
    </div>
  );
};

export default ImageUpload;
