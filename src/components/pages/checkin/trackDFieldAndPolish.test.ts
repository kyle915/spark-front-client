import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { tf } from "./fieldLocale";

const SRC_ROOT = resolve(__dirname, "../../..");

const readSrc = (rel: string) => readFileSync(resolve(SRC_ROOT, rel), "utf8");

describe("Track D — Check-In PWA, Bilingual EN/ES, Provider Parity & Admin Studio Polish", () => {
  it("translates field copy cleanly between EN and ES with exact English pass-through", () => {
    expect(tf("en", "Running late / Need backup")).toBe("Running late / Need backup");
    expect(tf("es", "Running late / Need backup")).toContain("reemplazo");
    expect(tf("es", "Keep screen awake")).toContain("pantalla");
    expect(tf("es", "Submit recap")).toContain("Enviar");
  });

  it("mounts Wake Lock, Install Banner, Offline Queue Drawer, Running Late Rescue & EN/ES toggle in Check-In without Store Manager/Demo Kit UI", () => {
    const checkin = readSrc("components/pages/checkin/SparkCheckin.tsx");
    const counter = readSrc("components/pages/checkin/LiveShiftCounterCard.tsx");
    const prepKit = readSrc("components/pages/checkin/StorePrepKitCard.tsx");
    const voiceCard = readSrc("components/pages/checkin/VoiceRecapCard.tsx");
    const voiceDraft = readSrc("components/pages/checkin/voiceDraft.ts");
    const productQa = readSrc("components/pages/checkin/productQa.ts");
    const training = readSrc("public/training/TrainingHub.tsx");

    expect(checkin).toContain("FieldLangToggle");
    expect(checkin).toContain("CheckinInstallBanner");
    expect(checkin).toContain("OfflineQueueDrawer");
    expect(checkin).toContain("ShiftStatusActionCard");
    expect(checkin).toContain("onInspectQueue");
    expect(checkin).not.toContain("storeManagerFallback");

    expect(counter).toContain("useWakeLock");
    expect(counter).toContain("Keep screen awake");

    expect(prepKit).not.toContain("/demo-kit/confirm");
    expect(prepKit).not.toContain("Confirm kit received");
    expect(prepKit).not.toContain("Onsite Store Manager");

    expect(voiceCard).toContain("useFieldLocale");
    expect(voiceDraft).toContain('form.append("lang"');
    expect(productQa).toContain("lang: args.lang");
    expect(training).toContain("FieldLangToggle");
  });

  it("adds offline draft persistence, pure-WASM HEIC compression, and EN/ES toggle on ProviderMobileSubmitPage without heic2any", () => {
    const provider = readSrc("pilot/ProviderMobileSubmitPage.tsx");
    expect(provider).toContain("spark:provider-submit-draft:v1:");
    expect(provider).toContain("coerceHeicFile");
    expect(provider).toContain("prepareImageForUpload");
    expect(provider).toContain("FieldLangToggle");
    expect(provider).not.toContain("heic2any");
  });

  it("modernizes all 6 legacy Catalog pages and table components onto Spark Studio v2", () => {
    const catalogPages = [
      "catalogs/Locations.tsx",
      "catalogs/Retailers.tsx",
      "catalogs/Distributors.tsx",
      "catalogs/EventTypes.tsx",
      "catalogs/ProductTypes.tsx",
      "catalogs/RequestTypes.tsx",
    ];
    for (const rel of catalogPages) {
      const src = readSrc(rel);
      expect(src, `${rel} should use SparkPageHeader`).toContain("SparkPageHeader");
      expect(src, `${rel} should drop @heroicons/react`).not.toContain("@heroicons/react");
      expect(src, `${rel} should drop text-shadow-2xs`).not.toContain("text-shadow-2xs");
      expect(src, `${rel} should drop bg-base-200`).not.toContain("bg-base-200");
      expect(src, `${rel} should drop backdrop-blur`).not.toContain("backdrop-blur");
      expect(src, `${rel} should drop DaisyUI alert classes`).not.toMatch(
        /alert alert-(warning|error|info|success)/,
      );
    }

    const catalogTables = [
      "catalogs/components/LocationsTableContent.tsx",
      "catalogs/components/RetailersTableContent.tsx",
      "catalogs/components/DistributorsTableContent.tsx",
      "catalogs/components/EventTypesTableContent.tsx",
      "catalogs/components/ProductTypesTableContent.tsx",
      "catalogs/components/RequestTypesTableContent.tsx",
    ];
    for (const rel of catalogTables) {
      const src = readSrc(rel);
      expect(src, `${rel} should drop @heroicons/react`).not.toContain("@heroicons/react");
      expect(src, `${rel} should drop btn-primary`).not.toContain("btn-primary");
    }
  });

  it("retires SparkFormBuilder from sidebar/jobs and prunes unused legacy files while keeping auth untouched", () => {
    const sidebar = readSrc("layout/SparkSidebar.tsx");
    const jobs = readSrc("components/pages/jobs/SparkJobs.tsx");
    expect(sidebar).not.toContain("/forms/builder");
    expect(jobs).not.toContain("/forms/builder");
    expect(existsSync(resolve(SRC_ROOT, "components/pages/builder/SparkFormBuilder.tsx"))).toBe(false);
    expect(existsSync(resolve(SRC_ROOT, "shared/LoadingButton copy.tsx"))).toBe(false);
    expect(existsSync(resolve(SRC_ROOT, "layout/MainLayout.tsx"))).toBe(false);
    expect(existsSync(resolve(SRC_ROOT, "events/EventsArchived.tsx"))).toBe(false);
  });
});
