import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { matchPath, MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { draftFromRateCard } from "@/components/pages/staffing/RateCardSheet";
import { DemoCompletionCardView } from "./DemoCompletionCard";
import { reliabilityFigure } from "./demoCompletion";

const completion = {
  days: 30,
  booked: 44,
  worked: 40,
  filed: 39,
  approved: 35,
  clientWaitHours: 20,
  clientWaitDemos: 35,
};
const reliability = {
  days: 30,
  scheduledShifts: 50,
  checkedInShifts: 48,
  onTimeCheckIns: 41,
  demosDueRecap: 40,
  recapsWithinDay: 30,
  recapsMissing: 1,
};
type Props = React.ComponentProps<typeof DemoCompletionCardView>;
const render = (patch: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <DemoCompletionCardView
        completion={completion}
        reliability={reliability}
        brand="Torch THC"
        {...patch}
      />
    </MemoryRouter>,
  );

describe("demo completion and reliability", () => {
  it("shows a count, not a percentage, when few shifts are behind it", () => {
    expect(reliabilityFigure(0, 0)).toBe("—");
    expect(reliabilityFigure(3, 4)).toBe("3 of 4");
    expect(reliabilityFigure(41, 48)).toBe("85%");
  });

  it("says whose numbers they are, what each is out of, and what is missing", () => {
    const html = render();
    expect(html).toContain("Torch THC · last 30 days");
    expect(html).toContain("41 of 48 check-ins");
    expect(html).toContain("2 of 50 booked shifts had no check-in");
    expect(html).toContain("30 of 40 demos");
    expect(html).toContain("1 demo still owes a recap, all past 24 hours");
    expect(render({ brand: "" })).toContain("All brands · last 30 days");
  });

  it("shows only recaps for a brand that uses walk-up check-in", () => {
    const html = render({
      reliability: { ...reliability, scheduledShifts: 0, checkedInShifts: 0, onTimeCheckIns: 0 },
    });
    expect(html).toContain("30 of 40 demos");
    expect(html).not.toContain("check-ins");
  });

  it("keeps the half that loaded and is not drawn when nothing was measured", () => {
    const only = render({ completion: null });
    expect(only).toContain("41 of 48 check-ins");
    expect(only).not.toContain("Booked or walk-up</span>");
    expect(render({ completion: null, reliability: null })).toBe("");
  });
});

describe("staff dashboard links", () => {
  const src = (rel: string) => readFileSync(resolve(__dirname, "../..", rel), "utf8");
  // The route table, without the catch-all.
  const routes = [...src("routes/AppRoutes.tsx").matchAll(/path: "(\/[a-z][^"]*)"/g)].map(
    (m) => m[1],
  );

  it.each([
    "components/dashboard/AdminWorkQueue.tsx",
    "components/dashboard/adminWorkQueueModel.ts",
    "components/dashboard/demoCompletion.ts",
    "components/dashboard/ClockSummaryCard.tsx",
    "components/dashboard/StaffingGlanceCard.tsx",
    "components/dashboard/TodayAttentionPanels.tsx",
    "components/dashboard/todayAttention.ts",
    "components/pages/recap-templates/SparkRecapTemplateCreate.tsx",
    "components/pages/recap-templates/SparkRecapTemplateEdit.tsx",
  ])("%s only links to pages that exist", (rel) => {
    const linked = [...src(rel).matchAll(/["`](\/[a-z][a-z/-]*)(?=["`?])/g)].map((m) => m[1]);
    expect(linked.length).toBeGreaterThan(0);
    const missing = linked.filter((to) => !routes.some((path) => matchPath(path, to)));
    expect(missing).toEqual([]);
  });
});

describe("rate card form", () => {
  it("starts empty for a brand with no rate card", () => {
    const draft = draftFromRateCard(null);
    expect(Object.values(draft).flat().join("")).toBe("");
  });
});
