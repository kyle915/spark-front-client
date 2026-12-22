import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import LazyAiMarkdown from "@/components/ai/LazyAiMarkdown";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import { routeTitleFor } from "@/layout/routeTitles";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { formatRecapFieldLabel } from "@/recap/recapFieldLabel";
import { checkinUrl, sparkFormUrl } from "@/utils/publicHosts";
import { formatShortEntityCode } from "@/utils/shortEntityCode";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readRepo(rel: string): string {
  return readFileSync(join(REPO_ROOT, rel), "utf8");
}

describe("Wave 25 — Clean-Tech All 12 Upgrades", () => {
  it("Item 1 & 2: fixes FusedKpiHeaderBand line-clamp-2 notes, tablet border reset, 5th mobile col-span & SparkThumb shimmer", () => {
    const html = renderToStaticMarkup(
      <FusedKpiHeaderBand
        items={[
          { key: "k1", label: "Consumers sampled", figure: "1,240" },
          { key: "k2", label: "Units sold", figure: "468" },
          {
            key: "k3",
            label: "Conversion %",
            figure: "45.9%",
            note: "Excludes 220 dry/non-retail samples",
          },
          { key: "k4", label: "Events run", figure: "24" },
          { key: "k5", label: "Avg / event", figure: "52" },
        ]}
        activeKey="k1"
        onSelect={() => {}}
      />,
    );
    expect(html).toContain("line-clamp-2");
    expect(html).toContain("sm:border-t-0");
    expect(html).toContain("col-span-2 sm:col-span-1");

    const thumbSrc = readRepo("src/shared/SparkThumb.tsx");
    expect(thumbSrc).toContain("skeleton-block");

    const stageSrc = readRepo("src/components/charts/ProgramPerformanceStage.tsx");
    expect(stageSrc).toContain("spark-scroll-fade");
  });

  it("Item 3: wires ClientSignalCountsQuery & PinnedPhotoRefsQuery eliminating Client Home probe & photo-wall waterfalls", () => {
    const ledgerSrc = readRepo(
      "src/components/pages/client-dashboard/ClientFieldSignalsLedger.tsx",
    );
    expect(ledgerSrc).toContain("ClientSignalCountsQuery");
    expect(ledgerSrc).not.toContain("OosSignalCountProbe");
    expect(ledgerSrc).toContain("LeafTabs");

    const proofSrc = readRepo(
      "src/components/pages/client-dashboard/ClientFieldProofStrip.tsx",
    );
    expect(proofSrc).toContain("PinnedPhotoRefsQuery");
    expect(proofSrc).not.toContain("first: 32");
  });

  it("Item 4: renders LazyAiMarkdown synchronously without raw ** markdown fallback flash & fixes double focus outline", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LazyAiMarkdown>{"Conversion rose **50.8%** across **14 stores**."}</LazyAiMarkdown>
      </MemoryRouter>,
    );
    expect(html).toContain("<strong");
    expect(html).toContain("50.8%");
    expect(html).not.toContain("**50.8%**");

    const chatSrc = readRepo("src/components/ai/BrandChatPanel.tsx");
    expect(chatSrc).toContain("spark-no-inner-focus-ring");
    expect(readRepo("src/components/ai/AskSparkMenu.tsx")).toContain(
      "useDismissableLayer",
    );
  });

  it("Item 5 & 6: fixes Billing client breadcrumb, search padding, ActionMorphButton inline-flex & ApprovalStoreTriagePane map bounds", () => {
    expect(routeTitleFor("/billing", { isClient: true })).toEqual({
      parent: "Brand & Account",
      title: "Billing & Invoices",
    });
    expect(routeTitleFor("/billing", { isClient: false })).toEqual({
      parent: "System",
      title: "Billing",
    });
    expect(routeTitleFor("/upcoming", { isClient: true })).toEqual({
      parent: "Schedule",
      title: "Schedule",
    });

    const btnHtml = renderToStaticMarkup(
      <ActionMorphButton phase="idle">Approve</ActionMorphButton>,
    );
    expect(btnHtml).toContain("inline-flex items-center gap-1.5 whitespace-nowrap");

    const triageSrc = readRepo(
      "src/components/pages/approvals/ApprovalStoreTriagePane.tsx",
    );
    expect(triageSrc).toContain('heightClassName="h-full"');
    expect(triageSrc).toContain("overflow-hidden");
  });

  it("Item 8, 9, 10 & 11: maps liked/asked/passed slugs, fixes R--901 codes & URL encoding, retires @heroicons/react, and bumps What's New", () => {
    expect(formatRecapFieldLabel("liked")).toBe("What shoppers loved");
    expect(formatRecapFieldLabel("asked")).toBe("Shopper questions");
    expect(formatRecapFieldLabel("passed")).toBe("Objections noted");

    expect(formatShortEntityCode("R", "recap-901")).toBe("R-P901");
    expect(formatShortEntityCode("R", "recap-901")).not.toContain("--");

    expect(sparkFormUrl("Spark Demo Beverage")).toContain(
      "/spark-form/Spark%20Demo%20Beverage",
    );
    expect(checkinUrl("LD TNBJ8K")).toContain("/checkin/LD%20TNBJ8K");

    const pkg = JSON.parse(readRepo("package.json")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["@heroicons/react"]).toBeUndefined();
    expect(pkg.devDependencies?.["@heroicons/react"]).toBeUndefined();

    const popoverSrc = readRepo("src/components/ui/popover.tsx");
    expect(popoverSrc).not.toContain("dark:bg-gray-800");
    expect(popoverSrc).toContain("var(--spark-surface)");

    const indexCss = readRepo("src/index.css");
    expect(indexCss).toContain("@theme inline");
    expect(indexCss).toContain("--color-spark-surface");

    expect(Boolean(LATEST_CLIENT_WHATS_NEW_ID)).toBe(true);
    expect(Boolean(LATEST_STAFF_WHATS_NEW_ID)).toBe(true);
  });
});
