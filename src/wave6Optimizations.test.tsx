import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { matchPublicFieldRouteKey } from "@/utils/publicFieldPreload";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import {
  downloadRebateTableTentPng,
  renderRebateTableTentDataUrl,
} from "@/utils/rebateTableTent";
import CrossTenantOpsTriageStrip from "@/components/dashboard/CrossTenantOpsTriageStrip";

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: "client",
    isAdmin: false,
    isClient: true,
    canToggleRole: false,
    setRole: () => {},
  }),
  useSparkRole: () => ({
    role: "client",
    isAdmin: false,
    isClient: true,
    canToggleRole: false,
    setRole: () => {},
  }),
}));

const SRC_DIR = path.resolve(__dirname);

describe("publicFieldPreload", () => {
  it("matches all 19 PublicFieldApp routes and prioritizes /checkin/:code/preview", () => {
    const cases: Array<[string, string | null]> = [
      ["/checkin/TH-123/preview", "checkin-preview"],
      ["/checkin/TH-123/preview/", "checkin-preview"],
      ["/checkin/TH-123", "checkin"],
      ["/provider-submit/CODE99", "provider-submit"],
      ["/workspace-share/tok-1", "workspace-share"],
      ["/spark-form/meadowlark", "spark-form"],
      ["/r/share-tok", "public-recap"],
      ["/training/TR-1", "training-hub"],
      ["/jobs/release/rel-tok", "public-jobs"],
      ["/jobs/job-tok", "public-jobs"],
      ["/clock/clk-tok", "public-clock"],
      ["/pitch/pitch-tok", "public-pitch"],
      ["/drop/drop-tok", "public-drop"],
      ["/rescue/res-tok", "public-rescue"],
      ["/report/rep-tok", "public-report"],
      ["/c/yuzu-trial", "campaign-upload"],
      ["/invoice/inv-tok", "public-invoice"],
      ["/live/live-tok", "client-live"],
      ["/program/prog-tok", "public-program"],
      ["/store-dossier/dos-tok", "public-store-dossier"],
      ["/photo-album/alb-tok", "public-photo-album"],
      ["/dashboard", null],
      ["/recaps/list", null],
      ["/", null],
    ];
    for (const [pathname, expected] of cases) {
      expect(matchPublicFieldRouteKey(pathname)).toBe(expected);
    }
  });
});

describe("buildRepeatDemoHref", () => {
  it("builds authenticated /requests/create URLs with venue, address, state, and SKUs", () => {
    const href = buildRepeatDemoHref({
      isAuthenticated: true,
      storeName: "Central Market Austin",
      address: "4001 N Lamar Blvd, Austin, TX",
      state: "TX",
      skuNames: ["Yuzu Ginger", "Meyer Lemon", "Yuzu Ginger"],
      sourceLabel: "reorder lead",
    });
    expect(href).toBeTruthy();
    const parsed = new URL(`https://client.igniteproductions.co${href}`);
    expect(parsed.pathname).toBe("/requests/create");
    expect(parsed.searchParams.get("venue")).toBe("Central Market Austin");
    expect(parsed.searchParams.get("address")).toBe("4001 N Lamar Blvd, Austin, TX");
    expect(parsed.searchParams.get("state")).toBe("TX");
    expect(parsed.searchParams.get("notes")).toContain("Yuzu Ginger, Meyer Lemon");
    expect(parsed.searchParams.get("notes")).toContain("reorder lead");
  });

  it("builds public /spark-form/:slug URLs and returns null when no brand slug exists", () => {
    const pub = buildRepeatDemoHref({
      isAuthenticated: false,
      requestUrlName: "meadowlark-botanicals",
      storeName: "Whole Foods Domain",
      address: "11920 Domain Dr",
      skuNames: ["Blood Orange"],
    });
    expect(pub).toBeTruthy();
    expect(pub).toContain("/spark-form/meadowlark-botanicals?");
    expect(pub).toContain("venue=Whole+Foods+Domain");
    expect(pub).toContain("Blood+Orange");

    expect(
      buildRepeatDemoHref({
        isAuthenticated: false,
        storeName: "Whole Foods Domain",
      }),
    ).toBeNull();
  });
});

describe("rebateTableTent", () => {
  it("renders a 1200x1600 table-tent PNG and triggers sanitized download", () => {
    const fakeCtx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      textAlign: "center",
      textBaseline: "middle",
      font: "",
      imageSmoothingEnabled: true,
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn(),
      measureText: vi.fn((t: string) => ({ width: t.length * 16 })),
    } as unknown as CanvasRenderingContext2D;

    const clickSpy = vi.fn();
    let capturedDownload = "";
    const fakeAnchor = {
      href: "",
      set download(v: string) {
        capturedDownload = v;
      },
      get download() {
        return capturedDownload;
      },
      click: clickSpy,
      remove: vi.fn(),
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeCtx),
      toDataURL: vi.fn(() => "data:image/png;base64,iVBORw0KGgo="),
    };
    const fakeDocument = {
      createElement: vi.fn((tagName: string) =>
        tagName.toLowerCase() === "canvas" ? fakeCanvas : fakeAnchor,
      ),
      body: {
        appendChild: vi.fn(),
      },
    };
    vi.stubGlobal("document", fakeDocument);

    try {
      const qrCanvas = fakeCanvas as unknown as HTMLCanvasElement;
      const dataUrl = renderRebateTableTentDataUrl({
        qrCanvas,
        slug: "Yuzu Trial!",
        brandName: "Meadowlark",
        campaignName: "Yuzu Trial Rebate",
        rewardLabel: "$3.00",
        product: "Yuzu Ginger 12oz",
        shareUrl: "https://client.igniteproductions.co/c/yuzu-trial",
      });
      expect(dataUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
      expect(fakeCanvas.width).toBe(1200);
      expect(fakeCanvas.height).toBe(1600);

      const ok = downloadRebateTableTentPng({
        qrCanvas,
        slug: "Yuzu Trial!",
        brandName: "Meadowlark",
        campaignName: "Yuzu Trial Rebate",
        rewardLabel: "$3.00",
        shareUrl: "https://client.igniteproductions.co/c/yuzu-trial",
      });
      expect(ok).toBe(true);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(capturedDownload).toBe("table-tent-yuzu-trial.png");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("CrossTenantOpsTriageStrip client isolation", () => {
  it("renders nothing in client view", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CrossTenantOpsTriageStrip />
      </MemoryRouter>,
    );
    expect(html).toBe("");
  });
});

describe("bundle split guardrails", () => {
  it("keeps PilotQueries.ts as a pure re-export barrel with zero inline graphql literals", () => {
    const barrel = fs.readFileSync(
      path.join(SRC_DIR, "api/queries/PilotQueries.ts"),
      "utf8",
    );
    expect(barrel).not.toContain("graphql`");

    const pilotPages = [
      "pilot/BrandWorkspacePage.tsx",
      "pilot/ProviderImportsPage.tsx",
      "pilot/DemoCostsPage.tsx",
      "pilot/FinanceQueuePage.tsx",
      "pilot/RetailerPosPage.tsx",
      "pilot/BuyerReportPage.tsx",
      "pilot/SelfServeOnboardingPage.tsx",
      "pilot/PlansAndBillingPage.tsx",
    ];
    for (const rel of pilotPages) {
      const src = fs.readFileSync(path.join(SRC_DIR, rel), "utf8");
      expect(src, `${rel} should import its split PilotQueries* module`).not.toContain(
        'from "@/api/queries/PilotQueries"',
      );
    }
  });

  it("routes AI answer renderers through LazyAiMarkdown instead of eager AiMarkdown", () => {
    const consumers = [
      "components/ai/AskAiModal.tsx",
      "components/ai/BrandChatPanel.tsx",
      "reports/CampaignReportAdminView.tsx",
      "components/pages/help/SparkHelpKnowledgePage.tsx",
    ];
    for (const rel of consumers) {
      const src = fs.readFileSync(path.join(SRC_DIR, rel), "utf8");
      expect(src, `${rel} should use LazyAiMarkdown`).toContain("LazyAiMarkdown");
      expect(src, `${rel} should not eagerly import ./AiMarkdown`).not.toMatch(
        /from ["'](?:\.\/|@\/components\/ai\/)AiMarkdown["']/,
      );
    }
  });
});
