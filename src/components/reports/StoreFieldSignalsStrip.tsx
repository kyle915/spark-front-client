import React from "react";
import { AlertTriangle, PackageCheck, Tag, UserCheck } from "lucide-react";

export interface StoreFieldSignalsData {
  hasSignals?: boolean;
  managerContact?: string | null;
  managerNote?: string | null;
  managerDate?: string | null;
  reorderDetail?: string | null;
  reorderDate?: string | null;
  competitorBrand?: string | null;
  competitorDetail?: string | null;
  competitorDate?: string | null;
  stockoutDetail?: string | null;
  stockoutDate?: string | null;
}

export const StoreFieldSignalsStrip: React.FC<{
  signals: StoreFieldSignalsData | null | undefined;
  lightTheme?: boolean;
}> = ({ signals, lightTheme = false }) => {
  if (!signals) return null;

  const cards: Array<{
    key: string;
    badge: string;
    title: string;
    detail: string;
    date: string;
    tone: "ok" | "warn" | "neutral";
    icon: React.ReactNode;
  }> = [];

  if (signals.reorderDetail) {
    cards.push({
      key: "reorder",
      badge: "Reorder Lead",
      title: "Store asked for replenishment",
      detail: signals.reorderDetail,
      date: signals.reorderDate || "",
      tone: "ok",
      icon: <PackageCheck size={13.5} />,
    });
  }
  if (signals.managerContact || signals.managerNote) {
    cards.push({
      key: "manager",
      badge: "Manager / Buyer Contact",
      title: signals.managerContact || "Store decision-maker note",
      detail: signals.managerNote || signals.managerContact || "",
      date: signals.managerDate || "",
      tone: "neutral",
      icon: <UserCheck size={13.5} />,
    });
  }
  if (signals.stockoutDetail) {
    cards.push({
      key: "stockout",
      badge: "Low Stock / OOS",
      title: "Shelf stock alert",
      detail: signals.stockoutDetail,
      date: signals.stockoutDate || "",
      tone: "warn",
      icon: <AlertTriangle size={13.5} />,
    });
  }
  if (signals.competitorDetail) {
    cards.push({
      key: "competitor",
      badge: "Competitor Promo",
      title: signals.competitorBrand
        ? `${signals.competitorBrand} activity`
        : "Competing shelf promo spotted",
      detail: signals.competitorDetail,
      date: signals.competitorDate || "",
      tone: "neutral",
      icon: <Tag size={13.5} />,
    });
  }

  if (cards.length === 0) return null;

  const surface = lightTheme ? "#ffffff" : "var(--spark-surface)";
  const border = lightTheme ? "#e2e4d8" : "var(--spark-border)";
  const ink = lightTheme ? "#14160f" : "var(--spark-text)";
  const meta = lightTheme ? "#5c6154" : "var(--spark-text-meta)";

  return (
    <section aria-label="Captured field intelligence" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="text-sm font-semibold m-0"
          style={{ color: ink }}
        >
          Field intelligence captured at this door
        </h2>
        <span className="text-[11px] tab-num" style={{ color: meta }}>
          Extracted from approved field recaps
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {cards.map((card) => {
          const pillStyle =
            card.tone === "ok"
              ? {
                  background: lightTheme ? "#ebf3e1" : "var(--spark-ok-bg)",
                  color: lightTheme ? "#2b4c08" : "var(--spark-ok-ink)",
                  border: `1px solid ${lightTheme ? "rgba(43,76,8,0.24)" : "var(--spark-ok-border)"}`,
                }
              : card.tone === "warn"
                ? {
                    background: "rgba(217, 119, 6, 0.12)",
                    color: lightTheme ? "#92400e" : "#d97706",
                    border: "1px solid rgba(217, 119, 6, 0.28)",
                  }
                : {
                    background: lightTheme ? "#f4f5ef" : "var(--spark-surface-2)",
                    color: ink,
                    border: `1px solid ${border}`,
                  };
          return (
            <div
              key={card.key}
              className="rounded-xl p-3.5 space-y-1.5"
              style={{
                background: surface,
                border: `1px solid ${border}`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                  style={pillStyle}
                >
                  {card.icon}
                  <span>{card.badge}</span>
                </span>
                {card.date ? (
                  <span className="text-[11px] tab-num" style={{ color: meta }}>
                    {card.date}
                  </span>
                ) : null}
              </div>
              <p className="text-xs font-semibold m-0" style={{ color: ink }}>
                {card.title}
              </p>
              {card.detail && card.detail !== card.title ? (
                <p className="text-xs leading-snug m-0" style={{ color: meta }}>
                  {card.detail}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default StoreFieldSignalsStrip;
