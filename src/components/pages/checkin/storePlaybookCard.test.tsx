import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StorePrepKitCard } from "./StorePrepKitCard";
import type { StorePrepKit } from "./storePrepKit";

describe("StorePrepKitCard auto-surfaced Store Playbook Cheat Sheet", () => {
  it("shows Store Playbook tips, fastest mover, and benchmark above the fold without clicking Open prep", () => {
    const kit: StorePrepKit = {
      logisticsNotes: "",
      lastShelfVisit: {
        eventDate: "2026-11-22",
        productOnShelf: "yes",
        priceTagVisible: "yes",
        storeName: "H-E-B #42",
      },
      skus: ["Mango 12oz", "Severed Lime 12oz"],
      resources: [],
      stockRisk: {
        level: "none",
        reason: "Last shelf visit (2026-11-22) showed the product on shelf.",
      },
      storePlaybook: {
        priorVisits: 4,
        lastVisitDate: "2026-11-22",
        avgConsumers: 118,
        avgUnitsSold: 24,
        conversionPct: 20.3,
        topSkuSummary: "Mango 12oz moves fastest (32 sold · 184 sampled)",
        topSkus: [{ name: "Mango 12oz", samples: 184, sold: 32 }],
        tips: [
          "Check in at Customer Service before setting up.",
          "Set up: Near cold box #2",
        ],
      },
    };

    const html = renderToStaticMarkup(
      <StorePrepKitCard kit={kit} accent="#C4D82E" />,
    );

    expect(html).toContain('data-testid="store-playbook-cheat-sheet"');
    expect(html).toContain("Store Playbook");
    expect(html).toContain("From 4 prior visits");
    expect(html).toContain("Mango 12oz moves fastest (32 sold · 184 sampled)");
    expect(html).toContain("Check in at Customer Service before setting up.");
    expect(html).toContain("Set up: Near cold box #2");
    expect(html).toContain("Store avg: 118 sampled · 24 sold · 20.3% conv");
    // Secondary drawer stays collapsed by default when risk is "none".
    expect(html).not.toContain("SKUs for this shift");
  });

  it("renders a playbook-only card even when logisticsNotes and resources are empty", () => {
    const kit: StorePrepKit = {
      logisticsNotes: "",
      lastShelfVisit: null,
      skus: [],
      resources: [],
      stockRisk: null,
      storePlaybook: {
        priorVisits: 1,
        lastVisitDate: "2026-11-18",
        avgConsumers: 90,
        avgUnitsSold: null,
        conversionPct: null,
        topSkuSummary: "Severed Lime leads sampling here (90 sampled)",
        topSkus: [{ name: "Severed Lime", samples: 90, sold: null }],
        tips: ["Ask for grocery manager at receiving desk."],
      },
    };

    const html = renderToStaticMarkup(
      <StorePrepKitCard kit={kit} accent="#14160f" />,
    );

    expect(html).toContain("From 1 prior visit");
    expect(html).toContain("Ask for grocery manager at receiving desk.");
    // No redundant Open prep button when there are no secondary items.
    expect(html).not.toContain("Open prep");
  });
});
