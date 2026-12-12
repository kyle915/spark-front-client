import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { activeMobileDockKey } from "@/layout/mobileDockItems";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Phase 3 Polish — Showcase Craft, Scroll Performance & UI Hygiene", () => {
  it("uses Space Grotesk typography in buyer and client recap PowerPoint exports", () => {
    for (const rel of [
      "src/public/pitch/buyerDeckPptx.ts",
      "src/components/pages/client-recap/clientRecapDeckPptx.ts",
    ]) {
      const src = read(rel);
      expect(src).toContain('typeface="Space Grotesk"');
      expect(src).not.toContain('typeface="Helvetica Neue"');
    }
  });

  it("upgrades PublicPitch, PublicProgram, and PublicCampaignReport with skeletons, single-layer editorial shells, and Button-in-Button CTAs", () => {
    const pitch = read("src/public/pitch/PublicPitch.tsx");
    expect(pitch).toContain("skeleton-block");
    expect(pitch).toContain("rounded-2xl p-5 sm:p-6");
    expect(pitch).not.toContain("rounded-[1.5rem] p-1.5");
    expect(pitch).toContain("active:scale-[0.98]");
    expect(pitch).not.toContain("Loading Buyer Pitch Deck…");

    const program = read("src/public/program/PublicProgram.tsx");
    expect(program).toContain("skeleton-block");
    expect(program).toContain("rounded-2xl p-5 sm:p-6");
    expect(program).not.toContain("rounded-[1.5rem] p-1.5");

    const report = read("src/public/reports/PublicCampaignReport.tsx");
    expect(report).toContain("ArrowDownToLine");
    expect(report).toContain("ImageDown");
    expect(report).not.toContain("↓ Download PDF");
    expect(report).not.toContain("↓ Photos .zip");
  });

  it("removes backdrop-blur from scrolling cards and replaces window scroll listeners", () => {
    for (const rel of [
      "src/events/components/EventCard.tsx",
      "src/requests/components/RequestCard.tsx",
      "src/events/components/EventForm.tsx",
      "src/requests/components/RequestForm.tsx",
      "src/events/TodayEventsMap.tsx",
      "src/recap/RecapView.tsx",
      "src/catalogs/Locations.tsx",
      "src/catalogs/Distributors.tsx",
      "src/catalogs/Retailers.tsx",
      "src/users/CreateUser.tsx",
      "src/public/form/components/ProductSelector.tsx",
      "src/utils/IndependentContractorAgreement.tsx",
    ]) {
      expect(read(rel), `${rel} should not use backdrop-blur`).not.toContain(
        "backdrop-blur",
      );
    }

    for (const rel of [
      "src/recap/BaNameFilter.tsx",
      "src/recap/SparkRecapsList.tsx",
      "src/requests/MasterTracker.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should not attach window scroll listener`).not.toContain(
        'window.addEventListener("scroll"',
      );
      expect(src).toContain(".spark-main-scroll");
    }
  });

  it("strips stray graphic emojis from chat, check-in, and recap UI surfaces", () => {
    for (const rel of [
      "src/chat/BroadcastComposer.tsx",
      "src/chat/ChatConversation.tsx",
      "src/components/pages/checkin/IdentifyStep.tsx",
      "src/components/pages/checkin/SparkCheckin.tsx",
      "src/recap/SparkRecapCreate.tsx",
      "src/recap/RecapCustomView.tsx",
    ]) {
      const src = read(rel);
      expect(src).not.toMatch(/[👥📎👋📷📍]/u);
    }
  });

  it("maps Plans, Inbox, Approvals, and Billing cleanly in mobile dock with safe-area bottom clearance", () => {
    expect(activeMobileDockKey("/inbox")).toBe("home");
    expect(activeMobileDockKey("/my-approvals")).toBe("home");
    expect(activeMobileDockKey("/approvals")).toBe("home");
    expect(activeMobileDockKey("/plans")).toBe("schedule");
    expect(activeMobileDockKey("/field-marketing")).toBe("schedule");
    expect(activeMobileDockKey("/billing")).toBe("reports");

    const layout = read("src/layout/Layout.tsx");
    expect(layout).toContain("env(safe-area-inset-bottom");

    const clients = read("src/components/pages/clients/SparkClients.tsx");
    const team = read("src/components/pages/team/SparkTeam.tsx");
    expect(clients).toContain("useProgressiveSlice");
    expect(team).toContain("useProgressiveSlice");
  });
});
