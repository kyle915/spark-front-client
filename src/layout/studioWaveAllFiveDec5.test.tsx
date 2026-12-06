import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GpsNotice } from "@/public/clock/PublicClock";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("All-5 Spark Studio & Ops Upgrades (Dec 5)", () => {
  it("Upgrade #1: embeds ClientApprovalsBody cleanly and strips AI chrome from client approvals", () => {
    const dash = read(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(dash).toContain("<ClientApprovalsBody embedded />");

    const clientApprovals = read(
      "src/components/pages/approvals/SparkClientApprovals.tsx",
    );
    expect(clientApprovals).toContain("embedded?: boolean");
    expect(clientApprovals).toContain("SparkPageHeader");
    expect(clientApprovals).not.toContain("NEEDS YOUR APPROVAL");
    expect(clientApprovals).not.toContain("AWAITING SIGN-OFF");
    expect(clientApprovals).not.toContain("J/K STEP");
    expect(clientApprovals).not.toContain("✓ Approve");
    expect(clientApprovals).not.toContain("✗ Decline");
  });

  it("Upgrade #2: sweeps Sparkles icons, colored borderLeft stripes, and glyph noise across client surfaces", () => {
    for (const rel of [
      "src/components/pages/map/SparkAccountMap.tsx",
      "src/components/store/StoreSheet.tsx",
      "src/components/pages/reports/ShelfVoicePage.tsx",
      "src/pilot/BuyerPitchDeckShareCard.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should remove Sparkles`).not.toContain("Sparkles");
    }

    const mapSrc = read("src/components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).toContain("Filtered view:");
    expect(mapSrc).not.toContain("AI filter:");

    for (const rel of [
      "src/public/pitch/PublicPitch.tsx",
      "src/reports/CampaignReportView.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should drop borderLeft stripes`).not.toContain(
        "borderLeft",
      );
    }

    const inbox = read("src/components/pages/inbox/SparkInbox.tsx");
    expect(inbox).not.toContain("fmtAgo(it.whenIso).toUpperCase()");
    expect(inbox).not.toContain("✓ Approve");
  });

  it("Upgrade #3: exposes admin Quiet Mode on bulk approvals and schema inputs", () => {
    const schema = read("schema_clients.graphql");
    expect(schema).toMatch(
      /input ApproveRequestInput\s*\{[\s\S]*?silent:\s*Boolean!?\s*=\s*false[\s\S]*?\}/,
    );
    expect(schema).toMatch(
      /input DeclineRequestInput\s*\{[\s\S]*?silent:\s*Boolean!?\s*=\s*false[\s\S]*?\}/,
    );

    const approvals = read(
      "src/components/pages/approvals/SparkApprovals.tsx",
    );
    expect(approvals).toContain("bulkSilent");
    expect(approvals).toContain("Quiet mode");
    expect(approvals).toContain("silent: true");
  });

  it("Upgrade #4: renders one-tap Attach GPS CTA and verified confirmation on PublicClock GpsNotice", () => {
    const deniedWithAttach = renderToStaticMarkup(
      <GpsNotice
        status="denied"
        onOpenGuide={() => {}}
        onAttachGps={() => {}}
      />,
    );
    expect(deniedWithAttach).toContain("Attach GPS to this shift");
    expect(deniedWithAttach).toContain("How to allow location →");

    const confirmedHtml = renderToStaticMarkup(
      <GpsNotice
        status="ok"
        attachedMessage="Verified GPS attached to this shift."
      />,
    );
    expect(confirmedHtml).toContain("Verified GPS attached to this shift.");

    const publicClock = read("src/public/clock/PublicClock.tsx");
    expect(publicClock).toContain("${base}/gps");
    expect(publicClock).toContain("attachGpsToActiveShift");
  });

  it("Upgrade #5: upgrades PublicApprove with co-branded studio plates, skeletons, and Maps link", () => {
    const approve = read("src/public/approve/PublicApprove.tsx");
    expect(approve).toContain("SparkMark");
    expect(approve).toContain("tenantLogoCandidates");
    expect(approve).toContain("tenantLogoPlate");
    expect(approve).toContain("skeleton-block");
    expect(approve).toContain("google.com/maps/search");
    expect(approve).toContain("Approve request");
    expect(approve).toContain("min-h-dvh");
    expect(approve).toContain("#f6f6f2");
    expect(approve).not.toContain("NEEDS YOUR APPROVAL");
    expect(approve).not.toContain("Loading request…");
    expect(approve).not.toContain("rounded-3xl");
    expect(approve).not.toContain("Georgia");
    expect(approve).not.toContain("#faf7f1");
  });
});
