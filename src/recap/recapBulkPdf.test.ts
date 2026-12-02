import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildBulkRecapPdfFilename,
  formatBulkDownloadPdfLabel,
  openOrDownloadRecapPdf,
} from "./recapBulkPdf";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("recapBulkPdf", () => {
  it("builds readable PDF filenames for single and multi-recap selections", () => {
    expect(
      buildBulkRecapPdfFilename({
        brand: "liquid-death",
        count: 3,
        dateIso: "2026-12-02T16:00:00Z",
      }),
    ).toBe("liquid_death_3_Recaps_2026_12_02.pdf");

    expect(
      buildBulkRecapPdfFilename({
        brand: null,
        count: 1,
        dateIso: "2026-12-02",
      }),
    ).toBe("Recap_2026_12_02.pdf");
  });

  it("formats idle and busy button labels clearly", () => {
    expect(formatBulkDownloadPdfLabel(3, false)).toBe("⬇ Download PDF (3)");
    expect(formatBulkDownloadPdfLabel(3, true)).toBe("Generating PDF (3)…");
  });

  it("falls back cleanly to window.open and location.assign when fetch or popups fail", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("CORS"));
    const openSpy = vi.fn().mockReturnValueOnce({} as Window).mockReturnValueOnce(null);
    const assignSpy = vi.fn();
    vi.stubGlobal("window", {
      open: openSpy,
      location: { assign: assignSpy },
      setTimeout,
    });

    const url =
      "https://storage.googleapis.com/sparkio-new/campaign-reports/sample.pdf";

    await expect(openOrDownloadRecapPdf(url, "sample.pdf")).resolves.toBe(
      "opened",
    );
    expect(openSpy).toHaveBeenCalledWith(url, "_blank", "noopener,noreferrer");
    expect(assignSpy).not.toHaveBeenCalled();

    await expect(openOrDownloadRecapPdf(url, "sample.pdf")).resolves.toBe(
      "opened",
    );
    expect(assignSpy).toHaveBeenCalledWith(url);
  });
});
