import { useState } from "react";
import { card, helperText, input, safeButtonAccent, inkOnAccent } from "./checkinStyles";
import { tf, useFieldLocale } from "./fieldLocale";

export interface ShiftStatusActionCardProps {
  apiBase: string;
  code: string;
  token: string;
  accent: string;
}

type StatusMode = "running_late" | "need_backup";

export default function ShiftStatusActionCard({
  apiBase,
  code,
  token,
  accent,
}: ShiftStatusActionCardProps) {
  const [lang] = useFieldLocale();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<StatusMode>("running_late");
  const [etaMinutes, setEtaMinutes] = useState<number>(15);
  const [requestBackup, setRequestBackup] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accentBg = safeButtonAccent(accent);
  const accentInk = inkOnAccent(accentBg);

  const submit = async () => {
    if (sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const resp = await fetch(
        `${apiBase}/api/public/checkin/${encodeURIComponent(code)}/shift-status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session: token,
            status: mode,
            etaMinutes: mode === "running_late" ? etaMinutes : undefined,
            requestBackup: mode === "need_backup" || requestBackup,
            note: note.trim(),
          }),
        },
      );
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        cascadeDispatched?: boolean;
        backupsAlerted?: number;
      };
      if (!resp.ok || !json.ok) {
        setErrorMsg(json.message || json.error || "Could not send alert. Call or text Ignite Ops.");
      } else {
        const extra =
          json.cascadeDispatched && (json.backupsAlerted ?? 0) > 0
            ? ` (${json.backupsAlerted} backup${json.backupsAlerted === 1 ? "" : "s"} alerted)`
            : "";
        setResultMsg((json.message || "Ignite ops notified.") + extra);
        setOpen(false);
      }
    } catch {
      setErrorMsg("No connection — call or text Ignite Ops directly if urgent.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      data-testid="shift-status-action-card"
      style={{ ...card, marginBottom: 12, padding: "12px 14px" }}
      aria-label={tf(lang, "Running late / Need backup")}
    >
      {resultMsg ? (
        <div
          role="status"
          style={{
            borderRadius: "var(--spark-radius-control)",
            padding: "9px 11px",
            background: "#f0fdf4",
            border: "1px solid #166534",
            color: "#14532d",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {resultMsg}
        </div>
      ) : !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          style={{
            width: "100%",
            minHeight: 44,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            background: "transparent",
            border: "none",
            padding: "6px 0",
            color: "#9a3412",
            fontSize: 13.5,
            fontWeight: 700,
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <span>{tf(lang, "Running late / Need backup")}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: "#5b6469" }}>
            Alert Ops →
          </span>
        </button>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              onClick={() => setMode("running_late")}
              style={{
                flex: 1,
                minHeight: 44,
                padding: "8px 10px",
                borderRadius: "var(--spark-radius-control)",
                border:
                  mode === "running_late"
                    ? "1.5px solid #171a1c"
                    : "1px solid rgba(23, 26, 28, 0.16)",
                background: mode === "running_late" ? "#fef3c7" : "#f8f9f9",
                color: "#171a1c",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {tf(lang, "Running late")}
            </button>
            <button
              type="button"
              onClick={() => setMode("need_backup")}
              style={{
                flex: 1,
                minHeight: 44,
                padding: "8px 10px",
                borderRadius: "var(--spark-radius-control)",
                border:
                  mode === "need_backup"
                    ? "1.5px solid #991b1b"
                    : "1px solid rgba(23, 26, 28, 0.16)",
                background: mode === "need_backup" ? "#fee2e2" : "#f8f9f9",
                color: mode === "need_backup" ? "#991b1b" : "#171a1c",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {tf(lang, "Need backup / Can't make it")}
            </button>
          </div>

          {mode === "running_late" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ ...helperText, margin: 0 }}>
                {tf(lang, "How many minutes late?")}
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                {[15, 30, 45, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEtaMinutes(m)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      padding: "8px 6px",
                      borderRadius: "var(--spark-radius-control)",
                      border:
                        etaMinutes === m
                          ? "1.5px solid #171a1c"
                          : "1px solid rgba(23, 26, 28, 0.14)",
                      background: etaMinutes === m ? "#171a1c" : "#ffffff",
                      color: etaMinutes === m ? "#ffffff" : "#171a1c",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    +{m}m
                  </button>
                ))}
              </div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  minHeight: 44,
                  fontSize: 13,
                  color: "#2c3235",
                  marginTop: 2,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={requestBackup}
                  onChange={(e) => setRequestBackup(e.target.checked)}
                />
                <span>{tf(lang, "Also alert backup ambassadors")}</span>
              </label>
            </div>
          ) : null}

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tf(lang, "Optional note for Ignite Ops…")}
            style={{ ...input, fontSize: 16 }}
          />

          {errorMsg ? (
            <p style={{ margin: 0, fontSize: 12, color: "#b91c1c" }}>{errorMsg}</p>
          ) : null}

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{
                minHeight: 44,
                padding: "10px 14px",
                borderRadius: "var(--spark-radius-control)",
                border: "1px solid rgba(23, 26, 28, 0.16)",
                background: "transparent",
                color: "#5b6469",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tf(lang, "Cancel")}
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void submit()}
              style={{
                flex: 1,
                minHeight: 44,
                padding: "10px 14px",
                borderRadius: "var(--spark-radius-control)",
                border: "none",
                background: mode === "need_backup" ? "#b91c1c" : accentBg,
                color: mode === "need_backup" ? "#ffffff" : accentInk,
                fontSize: 13.5,
                fontWeight: 700,
                cursor: sending ? "not-allowed" : "pointer",
                opacity: sending ? 0.6 : 1,
              }}
            >
              {sending ? tf(lang, "Sending alert…") : tf(lang, "Notify Ignite Ops")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
