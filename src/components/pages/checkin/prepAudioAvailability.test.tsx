import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StorePrepKitCard } from "./StorePrepKitCard";
import type { StorePrepKit } from "./storePrepKit";

const kit: StorePrepKit = {
  logisticsNotes: "Set up by the cold box",
  lastShelfVisit: null,
  skus: ["Mango 12oz"],
  resources: [],
  stockRisk: { level: "high", reason: "Out of stock on the last visit." },
};

function render(override: Partial<StorePrepKit> = {}): string {
  return renderToStaticMarkup(
    <StorePrepKitCard
      kit={{ ...kit, ...override }}
      accent="#14160f"
      origin="https://api.example.test"
      code="ABC123"
      session="session"
    />,
  );
}

describe("spoken prep brief button", () => {
  it("stays when the server says audio works, or is too old to say", () => {
    expect(render({ audioAvailable: true })).toContain("Listen to the store prep brief");
    expect(render()).toContain("Listen to the store prep brief");
  });

  it("goes away when audio can no longer be made, and the written brief stays", () => {
    const html = render({ audioAvailable: false });
    expect(html).not.toContain("Listen to the store prep brief");
    expect(html).toContain("Out of stock on the last visit.");
    expect(html).toContain("Mango 12oz");
  });

  it("is replaced by a plain note when the server turns a request down", () => {
    // No DOM in this suite, so check the wiring in the source.
    const src = readFileSync(resolve(__dirname, "StorePrepKitCard.tsx"), "utf-8");
    expect(src).toMatch(/data\.available === false\)[\s\S]{0,140}setAudioUnavailable\(true\)/);
    expect(src).toMatch(/canPlayAudio && audioUnavailable \? \(\s*<p/);
    expect(src).toContain("The same details are written below.");
  });
});
