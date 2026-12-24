import { useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import {
  RECEIPT_UPLOAD_PREP,
  prepareImageForUpload,
  snapshotFileToMemory,
} from "@/utils/compressImageForUpload";
import { apiOrigin } from "@/api/httpClient";
import { card, helperText } from "./checkinStyles";
import type { BrandReadinessState } from "./checkinTypes";

const inputStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "10px 12px",
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(23, 26, 28, 0.18)",
  background: "#ffffff",
  color: "#171a1c",
  fontSize: 14,
};

const CREDENTIAL_LABELS: Record<string, string> = {
  alcohol_cert: "Alcohol Server Cert (TABC / TIPS)",
  food_handler: "Food Handler Card",
  certification: "Brand / Industry Certification",
  other: "Other Credential",
};

const pillBase: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  borderRadius: "var(--spark-radius-control)",
  padding: "4px 10px",
  fontSize: 12,
  fontWeight: 700,
};

/**
 * Compact, offline-safe Brand Readiness & Compliance Credential card on
 * `/checkin/:code`. Shows certified status, links to `/training/:code` when
 * a readiness check is pending, and lets the BA upload missing credentials
 * (TABC / food handler / ID) directly without blocking clock-in.
 */
export function BrandReadinessCard({
  code,
  sessionToken,
  readiness,
  onUploaded,
}: {
  code: string;
  sessionToken: string | null;
  readiness: BrandReadinessState | null | undefined;
  onUploaded?: () => void;
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docType, setDocType] = useState(
    readiness?.missingCredentials?.[0] || "alcohol_cert",
  );
  const [title, setTitle] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [uploading, setUploading] = useState(false);
  const uploadingRef = useRef(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  if (!readiness || !readiness.hasHub) return null;
  const missing = readiness.missingCredentials ?? [];
  const needsQuiz = readiness.hasQuiz && !readiness.certified;
  const isRequiredCheckin = readiness.enforcementMode === "required_checkin";

  if (!needsQuiz && missing.length === 0) {
    if (!readiness.certified) return null;
    return (
      <div
        data-testid="checkin-brand-certified-pill"
        style={{
          marginBottom: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "8px 12px",
          borderRadius: "var(--spark-radius-control)",
          border: "1px solid rgba(22, 101, 52, 0.28)",
          background: "#f0fdf4",
          color: "#14532d",
          fontSize: 12.5,
          fontWeight: 600,
        }}
      >
        <span>
          Brand certified
          {readiness.quizVersion ? ` · v${readiness.quizVersion}` : ""}
        </span>
        {readiness.trainingUrl ? (
          <a
            href={readiness.trainingUrl}
            target="_blank"
            rel="noreferrer"
            style={{ color: "#166534", fontWeight: 700, textDecoration: "underline" }}
          >
            Open Brand Hub
          </a>
        ) : null}
      </div>
    );
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file || !sessionToken || uploadingRef.current) return;
    uploadingRef.current = true;
    setUploading(true);
    setUploadErr(null);
    setUploadMsg(null);
    setUploadWarnings([]);
    try {
      const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name);
      let uploadFile: File = file;
      if (!isPdf) {
        const memFile = await snapshotFileToMemory(file);
        uploadFile = await prepareImageForUpload(memFile, RECEIPT_UPLOAD_PREP);
      }
      const fd = new FormData();
      fd.append("session", sessionToken);
      fd.append("docType", docType);
      if (title.trim()) fd.append("title", title.trim());
      if (expiresOn.trim()) fd.append("expiresOn", expiresOn.trim());
      fd.append("file", uploadFile);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
      let res: Response;
      try {
        res = await fetch(
          `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/credentials/upload`,
          { method: "POST", body: fd, signal: controller.signal },
        );
      } finally {
        window.clearTimeout(timeoutId);
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        aiVerification?: {
          checked?: boolean;
          expiresOn?: string | null;
          warnings?: string[];
        } | null;
      };
      if (!res.ok || !data.ok) {
        setUploadErr(data.message || data.error || "Upload failed. Try again.");
      } else {
        const ai = data.aiVerification;
        const expNote = ai?.checked && ai.expiresOn ? ` (detected exp ${ai.expiresOn})` : "";
        setUploadMsg(`Credential uploaded for Ignite review${expNote}.`);
        setUploadWarnings(Array.isArray(ai?.warnings) ? ai.warnings.filter(Boolean) : []);
        setTitle("");
        setExpiresOn("");
        setUploadOpen(false);
        onUploaded?.();
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setUploadErr("Upload timed out — check your signal and try again.");
      } else {
        setUploadErr("You look offline — upload your credential once signal returns.");
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  };

  return (
    <section
      data-testid="checkin-brand-readiness-card"
      style={{
        ...card,
        marginBottom: 12,
        border: isRequiredCheckin
          ? "1px solid #b45309"
          : "1px solid rgba(23, 26, 28, 0.14)",
        background: isRequiredCheckin ? "#fffbeb" : "#ffffff",
      }}
      aria-label="Brand readiness"
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            ...pillBase,
            background: isRequiredCheckin ? "#fef3c7" : "#f2f4f4",
            color: isRequiredCheckin ? "#92400e" : "#171a1c",
            border: "1px solid rgba(23, 26, 28, 0.12)",
          }}
        >
          {readiness.needsRecert
            ? "Brand re-certification needed"
            : needsQuiz
              ? "3-min brand check"
              : "Credential requested"}
        </span>
        {isRequiredCheckin ? (
          <span style={{ fontSize: 12.5, color: "#92400e", fontWeight: 600 }}>
            Complete when signal allows
          </span>
        ) : null}
      </div>

      {needsQuiz ? (
        <p style={{ ...helperText, margin: "8px 0 0", color: "#2c3235" }}>
          {readiness.needsRecert
            ? "This brand updated its guide. Take the quick check in the Brand Hub to stay certified."
            : "Review talking points, shopper FAQs, and pass the quick readiness check."}
        </p>
      ) : null}

      {missing.length > 0 ? (
        <p style={{ ...helperText, margin: "6px 0 0", color: "#78350f", fontWeight: 600 }}>
          Missing credential:{" "}
          {missing.map((m) => CREDENTIAL_LABELS[m] || m).join(", ")}
        </p>
      ) : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {readiness.trainingUrl ? (
          <a
            href={readiness.trainingUrl}
            target="_blank"
            rel="noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: 44,
              padding: "0 14px",
              borderRadius: "var(--spark-radius-control)",
              background: "#171a1c",
              color: "var(--spark-ok-ink)",
              fontSize: 13,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            {needsQuiz ? "Complete Brand Check" : "Open Brand Hub"}
          </a>
        ) : null}
        {sessionToken ? (
          <button
            type="button"
            onClick={() => setUploadOpen((v) => !v)}
            style={{
              minHeight: 44,
              padding: "0 12px",
              borderRadius: "var(--spark-radius-control)",
              border: "1px solid rgba(23, 26, 28, 0.2)",
              background: "#ffffff",
              color: "#171a1c",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {uploadOpen ? "Close upload" : "Upload credential"}
          </button>
        ) : null}
      </div>

      {uploadMsg ? (
        <p style={{ ...helperText, margin: "8px 0 0", color: "#166534", fontWeight: 600 }}>
          {uploadMsg}
        </p>
      ) : null}
      {uploadWarnings.length > 0 ? (
        <div
          style={{
            marginTop: 8,
            padding: "8px 10px",
            borderRadius: "var(--spark-radius-control)",
            background: "#fffbeb",
            border: "1px solid #f59e0b",
            color: "#92400e",
            fontSize: 12,
            lineHeight: 1.45,
          }}
        >
          <strong>Double-check your upload:</strong>{" "}
          {uploadWarnings.join(" · ")}
        </div>
      ) : null}
      {uploadErr ? (
        <p style={{ ...helperText, margin: "8px 0 0", color: "#b91c1c", fontWeight: 600 }}>
          {uploadErr}
        </p>
      ) : null}

      {uploadOpen ? (
        <div
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: "1px solid rgba(23, 26, 28, 0.1)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <select
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            aria-label="Credential type"
            style={inputStyle}
          >
            {Object.entries(CREDENTIAL_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Label (optional, e.g. TX TABC)"
            style={inputStyle}
          />
          <label style={{ ...helperText, margin: 0 }}>
            Expiration date (optional)
            <input
              type="date"
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
              style={{ ...inputStyle, marginTop: 4 }}
            />
          </label>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: 44,
              borderRadius: "var(--spark-radius-control)",
              background: "#171a1c",
              color: "#fff",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: uploading ? "wait" : "pointer",
              opacity: uploading ? 0.65 : 1,
            }}
          >
            {uploading ? "Uploading…" : "Choose photo or PDF"}
            <input
              type="file"
              accept="image/*,application/pdf,.heic,.heif"
              disabled={uploading}
              onChange={(e) => void handleFileChange(e)}
              style={{ display: "none" }}
            />
          </label>
        </div>
      ) : null}
    </section>
  );
}
