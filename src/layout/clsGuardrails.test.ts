import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const readRepoFile = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("layout-shift (CLS) guardrails", () => {
  it("defines metric-matched Space Grotesk & JetBrains Mono fallback @font-face rules", () => {
    const fontsCss = readRepoFile("public/fonts/fonts.css");
    expect(fontsCss).toContain("font-family: 'Space Grotesk Fallback'");
    expect(fontsCss).toContain("size-adjust: 109.69%");
    expect(fontsCss).toContain("font-family: 'JetBrains Mono Fallback'");
    expect(fontsCss).toContain("size-adjust: 99.98%");

    const indexCss = readRepoFile("src/index.css");
    expect(indexCss).toContain("'Space Grotesk', 'Space Grotesk Fallback'");
    expect(indexCss).toContain("'JetBrains Mono', 'JetBrains Mono Fallback'");
  });

  it("reserves scrollbar-gutter on html and the signed-in main scroll container", () => {
    const indexCss = readRepoFile("src/index.css");
    expect(indexCss).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable/s);
    expect(indexCss).toMatch(/\.spark-main-scroll\s*\{[^}]*scrollbar-gutter:\s*stable/s);

    const layoutTsx = readRepoFile("src/layout/Layout.tsx");
    expect(layoutTsx).toContain("spark-main-scroll");
  });

  it("uses RecapsCardGridSkeleton and non-null RmmFilterDropdown Suspense fallback on /recaps", () => {
    const recapsList = readRepoFile("src/recap/SparkRecapsList.tsx");
    expect(recapsList).toContain("RecapsCardGridSkeleton");
    expect(recapsList).not.toMatch(
      /<Suspense\s+fallback=\{null\}>\s*<RmmFilterDropdown/s,
    );
  });

  it("reserves 4:3 hero aspect-ratio and structured loading skeleton on public /r/:token recaps", () => {
    const publicRecap = readRepoFile("src/public/recaps/PublicRecap.tsx");
    expect(publicRecap).toContain('aspectRatio: "4 / 3"');
    expect(publicRecap).toContain('aria-label="Loading recap"');
    expect(publicRecap).not.toContain("Loading recap…");
  });

  it("expands wide ops and finance table pages to w-full max-w-[1600px]", () => {
    for (const rel of [
      "src/components/pages/approvals/SparkApprovals.tsx",
      "src/components/pages/wingspan/SparkPayroll.tsx",
      "src/components/pages/wingspan/SparkPayments.tsx",
      "src/components/pages/people/SparkPendingAmbassadors.tsx",
      "src/components/pages/receipts/SparkReceipts.tsx",
      "src/components/pages/pnl/SparkPnl.tsx",
      "src/components/pages/field-sampling-report/SparkFieldSamplingReport.tsx",
    ]) {
      expect(readRepoFile(rel), rel).toContain("w-full max-w-[1600px]");
    }
  });
});
