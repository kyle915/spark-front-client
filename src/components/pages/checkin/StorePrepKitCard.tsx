import { useEffect, useRef, useState, type CSSProperties } from "react";
import { card, helperText, hexRelativeLuminance, inkOnAccent, safeButtonAccent } from "./checkinStyles";
import { tf, useFieldLocale } from "./fieldLocale";
import {
  formatStorePlaybookBenchmark,
  normalizeStorePlaybook,
  shelfStatusLabel,
  storePrepKitHasContent,
  storePrepKitShouldStartOpen,
  storePrepKitShowsPinnedPlaybook,
  storePrepKitShowsPinnedRisk,
  type StorePlaybook,
  type StorePrepDemoKit,
  type StorePrepKit,
  type StorePrepManager,
} from "./storePrepKit";

const title: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  margin: 0,
  color: "#1c1917",
};

function riskStyles(level: "none" | "watch" | "high"): CSSProperties {
  switch (level) {
    case "high":
      return {
        border: "1px solid #b45309",
        background: "#fffbeb",
        color: "#78350f",
      };
    case "watch":
      return {
        border: "1px solid #a16207",
        background: "#fefce8",
        color: "#713f12",
      };
    case "none":
      return {
        border: "1px solid #166534",
        background: "#f0fdf4",
        color: "#14532d",
      };
    default: {
      const _exhaustive: never = level;
      return _exhaustive;
    }
  }
}

function RiskBanner({
  risk,
}: {
  risk: NonNullable<StorePrepKit["stockRisk"]>;
}) {
  return (
    <div
      role="status"
      style={{
        ...riskStyles(risk.level),
        borderRadius: 12,
        padding: "10px 12px",
        fontSize: 13,
        lineHeight: 1.4,
        fontWeight: 600,
      }}
    >
      {risk.reason}
    </div>
  );
}

function StorePlaybookCheatSheet({
  logisticsNotes,
  playbook,
  accent,
}: {
  logisticsNotes: string;
  playbook: StorePlaybook | null;
  accent: string;
}) {
  const cleanLogistics = logisticsNotes.trim();
  const benchmark = formatStorePlaybookBenchmark(playbook);
  const brightAccent = (hexRelativeLuminance(accent) ?? 1) > 0.84;

  return (
    <div
      data-testid="store-playbook-cheat-sheet"
      style={{
        marginTop: 10,
        borderRadius: 12,
        padding: "11px 12px",
        border: "1px solid rgba(28, 25, 23, 0.12)",
        background: "#fafaf8",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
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
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "#1c1917",
          }}
        >
          Store Cheat Sheet
        </span>
        {playbook && playbook.priorVisits > 0 ? (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: "#57534e",
              background: "#f5f5f4",
              border: "1px solid rgba(28, 25, 23, 0.10)",
              borderRadius: 999,
              padding: "2px 8px",
            }}
          >
            From {playbook.priorVisits} prior visit
            {playbook.priorVisits === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>

      {cleanLogistics ? (
        <p
          style={{
            margin: 0,
            fontSize: 13.5,
            lineHeight: 1.45,
            color: "#1c1917",
            fontWeight: 600,
            whiteSpace: "pre-wrap",
          }}
        >
          {cleanLogistics}
        </p>
      ) : null}

      {playbook?.topSkuSummary ? (
        <div
          style={{
            borderRadius: 10,
            padding: "7px 10px",
            background: brightAccent ? "#f5f5f4" : `${accent}18`,
            border: brightAccent
              ? "1px solid rgba(28, 25, 23, 0.14)"
              : `1px solid ${accent}55`,
            fontSize: 13,
            lineHeight: 1.4,
            fontWeight: 700,
            color: "#1c1917",
          }}
        >
          {playbook.topSkuSummary}
        </div>
      ) : null}

      {playbook && playbook.tips.length > 0 ? (
        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            display: "flex",
            flexDirection: "column",
            gap: 5,
            color: "#292524",
            fontSize: 13,
            lineHeight: 1.42,
          }}
        >
          {playbook.tips.map((tip, idx) => (
            <li key={`${idx}-${tip.slice(0, 24)}`} style={{ fontWeight: 500 }}>
              {tip}
            </li>
          ))}
        </ul>
      ) : null}

      {benchmark ? (
        <p
          style={{
            margin: 0,
            fontSize: 12,
            color: "#57534e",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {benchmark}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Pre-shift Store Playbook & Prep Kit on walk-up check-in: auto-surfaces a
 * compact Store Cheat Sheet (prior recap tips, fastest-moving SKU, store
 * logistics, and store benchmark) above the fold immediately on check-in,
 * alongside collapsible shelf checks, SKUs, talking points, and BA materials.
 */
export function StorePrepKitCard({
  kit,
  accent,
  storeManagerFallback,
  apiBase,
  code,
  sessionToken,
}: {
  kit: StorePrepKit | null | undefined;
  accent: string;
  storeManagerFallback?: StorePrepManager | null;
  apiBase?: string;
  code?: string;
  sessionToken?: string;
}) {
  const [lang] = useFieldLocale();
  const riskWantsOpen = storePrepKitShouldStartOpen(kit);
  const [open, setOpen] = useState(riskWantsOpen);
  const [faqQuery, setFaqQuery] = useState("");
  const [confirmedKits, setConfirmedKits] = useState<Record<string, string>>({});
  const [confirmingKitUuid, setConfirmingKitUuid] = useState<string | null>(null);
  const [kitError, setKitError] = useState<string | null>(null);
  // Kit often arrives after identify (store chosen) while this card stays
  // mounted — open once when watch/high risk first shows up.
  const autoOpenedForRisk = useRef(riskWantsOpen);
  useEffect(() => {
    if (!riskWantsOpen || autoOpenedForRisk.current) return;
    autoOpenedForRisk.current = true;
    setOpen(true);
  }, [riskWantsOpen]);
  const manager = kit?.storeManager ?? storeManagerFallback ?? null;
  const demoKits: StorePrepDemoKit[] = kit?.demoKits ?? [];
  if (!storePrepKitHasContent(kit) && !manager && demoKits.length === 0) {
    return null;
  }
  const safeKit: StorePrepKit = kit ?? {
    logisticsNotes: "",
    lastShelfVisit: null,
    skus: [],
    resources: [],
    stockRisk: null,
  };

  const confirmDemoKit = async (kitUuid: string) => {
    if (!apiBase || !code || !sessionToken || confirmingKitUuid) return;
    setConfirmingKitUuid(kitUuid);
    setKitError(null);
    try {
      const resp = await fetch(
        `${apiBase}/api/public/checkin/${encodeURIComponent(code)}/demo-kit/confirm`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session: sessionToken, kitUuid }),
        },
      );
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        demoKit?: { confirmedAt?: string | null };
      };
      if (!resp.ok || !json.ok) {
        setKitError(json.message || json.error || "Could not confirm demo kit receipt.");
      } else {
        setConfirmedKits((prev) => ({
          ...prev,
          [kitUuid]: json.demoKit?.confirmedAt || new Date().toISOString(),
        }));
      }
    } catch {
      setKitError("No connection — try confirming kit receipt again when back online.");
    } finally {
      setConfirmingKitUuid(null);
    }
  };

  const accentBg = safeButtonAccent(accent);
  const accentInk = inkOnAccent(accentBg);
  const risk = safeKit.stockRisk;
  const playbook = normalizeStorePlaybook(safeKit.storePlaybook);
  const showPinnedRisk = storePrepKitShowsPinnedRisk(safeKit);
  const showPinnedPlaybook = storePrepKitShowsPinnedPlaybook(safeKit);
  const talkingPoints = (safeKit.talkingPoints ?? "").trim();
  const targetMsrp = (safeKit.targetMsrp ?? "").trim();
  const shopperFaqs = safeKit.shopperFaqs ?? [];
  const filteredFaqs = faqQuery.trim()
    ? shopperFaqs.filter((f) => {
        const q = faqQuery.trim().toLowerCase();
        return (
          f.question.toLowerCase().includes(q) ||
          f.answer.toLowerCase().includes(q)
        );
      })
    : shopperFaqs;
  const secondaryCount =
    (safeKit.lastShelfVisit ? 1 : 0) +
    (safeKit.skus?.length ? 1 : 0) +
    (safeKit.resources?.length ? 1 : 0) +
    (shopperFaqs.length ? 1 : 0) +
    (talkingPoints || targetMsrp ? 1 : 0);

  return (
    <section style={{ ...card, marginBottom: 12 }} aria-label="Store prep kit">
      {secondaryCount > 0 ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          style={{
            display: "flex",
            width: "100%",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: 0,
            border: "none",
            background: "transparent",
            cursor: "pointer",
            font: "inherit",
            color: "inherit",
            textAlign: "left",
            minHeight: 44,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p style={title}>
              {showPinnedPlaybook ? "Store Playbook" : "Store Prep Kit"}
            </p>
            {!open ? (
              <p style={{ ...helperText, margin: "2px 0 0", color: "#57534e" }}>
                {showPinnedPlaybook
                  ? shopperFaqs.length
                    ? `Shelf checks, SKUs, ${shopperFaqs.length} FAQs & materials inside`
                    : "Shelf checks, SKUs & BA materials inside"
                  : shopperFaqs.length
                    ? `Pitch, SKUs, ${shopperFaqs.length} shopper FAQs & materials`
                    : "Logistics, shelf notes, SKUs & BA materials"}
              </p>
            ) : null}
          </div>
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: "#1c1917",
              flexShrink: 0,
              textDecoration: open ? "none" : "underline",
              textUnderlineOffset: 2,
            }}
          >
            {open ? "Hide" : "Open prep"}
          </span>
        </button>
      ) : (
        <div style={{ minWidth: 0 }}>
          <p style={title}>
            {showPinnedPlaybook ? "Store Playbook" : "Store Prep Kit"}
          </p>
        </div>
      )}

      {/* Stock risk stays visible above the fold even when secondary prep is collapsed. */}
      {showPinnedRisk && risk ? (
        <div style={{ marginTop: 10 }}>
          <RiskBanner risk={risk} />
        </div>
      ) : null}

      {/* Store Playbook Cheat Sheet auto-surfaces above the fold on check-in. */}
      {showPinnedPlaybook ? (
        <StorePlaybookCheatSheet
          logisticsNotes={safeKit.logisticsNotes ?? ""}
          playbook={playbook}
          accent={accent}
        />
      ) : null}

      {/* Onsite Store Manager Contact — 1-tap call right inside Store Prep Kit */}
      {manager && (manager.name || manager.phone) ? (
        <div
          data-testid="store-manager-contact"
          style={{
            marginTop: 10,
            borderRadius: 12,
            padding: "9px 12px",
            border: "1px solid rgba(28, 25, 23, 0.12)",
            background: "#fafaf8",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p
              style={{
                margin: 0,
                fontSize: 10.5,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#57534e",
              }}
            >
              {tf(lang, "Onsite Store Manager")}
            </p>
            <p style={{ margin: "2px 0 0", fontSize: 13.5, fontWeight: 700, color: "#1c1917" }}>
              {manager.name || manager.phone}
              {manager.name && manager.phone ? (
                <span style={{ fontWeight: 500, color: "#57534e" }}> · {manager.phone}</span>
              ) : null}
            </p>
          </div>
          {manager.phone ? (
            <a
              href={`tel:${manager.phone.replace(/[^\d+]/g, "")}`}
              style={{
                padding: "7px 12px",
                borderRadius: 10,
                border: "1px solid rgba(28, 25, 23, 0.18)",
                background: "#ffffff",
                color: "#1c1917",
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              {tf(lang, "Call")}
            </a>
          ) : null}
        </div>
      ) : null}

      {/* Assigned Demo Kit Custody — 1-tap receipt confirmation */}
      {demoKits.length > 0 ? (
        <div
          data-testid="store-prep-demo-kits"
          style={{
            marginTop: 10,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {demoKits.map((dk) => {
            const confirmedIso = confirmedKits[dk.uuid] || dk.confirmedAt;
            const isConfirmed = Boolean(confirmedIso);
            const busyHere = confirmingKitUuid === dk.uuid;
            return (
              <div
                key={dk.uuid}
                style={{
                  borderRadius: 12,
                  padding: "10px 12px",
                  border: isConfirmed
                    ? "1px solid #166534"
                    : "1px solid rgba(28, 25, 23, 0.16)",
                  background: isConfirmed ? "#f0fdf4" : "#fafaf8",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 10.5,
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: isConfirmed ? "#14532d" : "#57534e",
                    }}
                  >
                    {tf(lang, "Assigned Demo Kit")} · {dk.kitCode}
                  </p>
                  <p style={{ margin: "2px 0 0", fontSize: 13.5, fontWeight: 700, color: "#1c1917" }}>
                    {dk.kitName}
                  </p>
                  {dk.contents ? (
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "#57534e" }}>
                      {dk.contents}
                    </p>
                  ) : null}
                  {dk.returnDueAt ? (
                    <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#9a3412", fontWeight: 600 }}>
                      {tf(lang, "Return due")}: {dk.returnDueAt}
                    </p>
                  ) : null}
                </div>
                {isConfirmed ? (
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "#14532d",
                      padding: "5px 10px",
                      borderRadius: 999,
                      background: "#dcfce7",
                    }}
                  >
                    ✓ {tf(lang, "Kit receipt confirmed")}
                  </span>
                ) : apiBase && code && sessionToken ? (
                  <button
                    type="button"
                    disabled={busyHere}
                    onClick={() => void confirmDemoKit(dk.uuid)}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 10,
                      border: "none",
                      background: accentBg,
                      color: accentInk,
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: busyHere ? "not-allowed" : "pointer",
                      opacity: busyHere ? 0.6 : 1,
                    }}
                  >
                    {busyHere ? tf(lang, "Confirming…") : tf(lang, "Confirm kit received")}
                  </button>
                ) : null}
              </div>
            );
          })}
          {kitError ? (
            <p style={{ margin: 0, fontSize: 12, color: "#b91c1c" }}>{kitError}</p>
          ) : null}
        </div>
      ) : null}

      {open && secondaryCount > 0 ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            marginTop: 12,
            paddingTop: showPinnedPlaybook ? 10 : 0,
            borderTop: showPinnedPlaybook
              ? "1px solid rgba(28, 25, 23, 0.08)"
              : "none",
          }}
        >
          {safeKit.lastShelfVisit ? (
            <div>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#1c1917",
                }}
              >
                Last shelf check
              </p>
              <p style={{ ...helperText, margin: "4px 0 0" }}>
                {shelfStatusLabel(safeKit.lastShelfVisit.productOnShelf)}
                {safeKit.lastShelfVisit.eventDate
                  ? ` · ${safeKit.lastShelfVisit.eventDate}`
                  : ""}
                {safeKit.lastShelfVisit.priceTagVisible === "yes"
                  ? " · Price tag seen"
                  : safeKit.lastShelfVisit.priceTagVisible === "no"
                    ? " · No price tag"
                    : ""}
              </p>
            </div>
          ) : null}

          {talkingPoints || targetMsrp ? (
            <div>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#1c1917",
                }}
              >
                Pitch &amp; price
                {targetMsrp ? ` · Target MSRP $${targetMsrp.replace(/^\$/, "")}` : ""}
              </p>
              {talkingPoints ? (
                <p
                  style={{
                    ...helperText,
                    margin: "4px 0 0",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {talkingPoints}
                </p>
              ) : null}
            </div>
          ) : null}

          {safeKit.skus?.length ? (
            <div>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#1c1917",
                }}
              >
                SKUs for this shift
              </p>
              <p style={{ ...helperText, margin: "4px 0 0" }}>
                {safeKit.skus.join(" · ")}
              </p>
            </div>
          ) : null}

          {shopperFaqs.length > 0 ? (
            <div data-testid="store-prep-shopper-faqs" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <p
                  style={{
                    ...helperText,
                    fontWeight: 700,
                    margin: 0,
                    color: "#1c1917",
                  }}
                >
                  Shopper FAQs ({shopperFaqs.length})
                </p>
                <span style={{ fontSize: 11, color: "#57534e", fontWeight: 600 }}>
                  Saved offline
                </span>
              </div>
              {shopperFaqs.length >= 4 ? (
                <input
                  type="search"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  placeholder="Filter FAQs (e.g. sugar, caffeine, price)…"
                  aria-label="Filter shopper FAQs"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "9px 11px",
                    borderRadius: 10,
                    border: "1px solid rgba(28, 25, 23, 0.16)",
                    background: "#fafaf8",
                    fontSize: 13.5,
                    color: "#1c1917",
                  }}
                />
              ) : null}
              {filteredFaqs.length === 0 ? (
                <p style={{ ...helperText, margin: 0, color: "#57534e" }}>
                  No FAQs match &ldquo;{faqQuery.trim()}&rdquo;.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {filteredFaqs.map((faq, idx) => (
                    <div
                      key={`${idx}-${faq.question.slice(0, 24)}`}
                      style={{
                        borderRadius: 10,
                        padding: "9px 11px",
                        border: "1px solid rgba(28, 25, 23, 0.10)",
                        background: "#fafaf8",
                      }}
                    >
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#1c1917",
                          lineHeight: 1.35,
                        }}
                      >
                        {faq.question}
                      </p>
                      <p
                        style={{
                          margin: "4px 0 0",
                          fontSize: 13,
                          color: "#44403c",
                          lineHeight: 1.45,
                        }}
                      >
                        {faq.answer}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {safeKit.resources?.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p
                style={{
                  ...helperText,
                  fontWeight: 700,
                  margin: 0,
                  color: "#1c1917",
                }}
              >
                BA materials
              </p>
              {safeKit.resources.map((r, i) => (
                <a
                  key={`${r.url}-${i}`}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: "block",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border:
                      (hexRelativeLuminance(accent) ?? 1) > 0.84
                        ? "1px solid rgba(28, 25, 23, 0.18)"
                        : `1px solid ${accent}55`,
                    background:
                      (hexRelativeLuminance(accent) ?? 1) > 0.84
                        ? "#faf7f1"
                        : `${accent}14`,
                    color: "#1c1917",
                    fontWeight: 600,
                    fontSize: 14,
                    textDecoration: "none",
                    minHeight: 44,
                  }}
                >
                  {r.label}
                  {r.note ? (
                    <span
                      style={{
                        display: "block",
                        fontWeight: 500,
                        fontSize: 12,
                        color: "#44403c",
                      }}
                    >
                      {r.note}
                    </span>
                  ) : null}
                </a>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
