import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DEFAULT_LOADING_LABEL,
  resolveLoadingLabel,
  SLOW_LOAD_DELAY_MS,
  STILL_LOADING_LABEL,
} from "./loadingCopy";
import { SparkWorkingIndicator } from "./SparkWorkingIndicator";

describe("SparkWorkingIndicator & quiet loading contract", () => {
  it("replaces rotating phrases with calm uniform loading copy and a 5s threshold", () => {
    expect(SLOW_LOAD_DELAY_MS).toBe(5000);
    expect(DEFAULT_LOADING_LABEL).toBe("Loading");
    expect(STILL_LOADING_LABEL).toBe("Still loading");
    expect(resolveLoadingLabel()).toBe("Loading");
    expect(resolveLoadingLabel("   ")).toBe("Loading");
    expect(resolveLoadingLabel("Loading recaps")).toBe("Loading recaps");

    const copySrc = readFileSync(resolve(__dirname, "loadingCopy.ts"), "utf8");
    expect(copySrc).not.toContain("One second —");
    expect(copySrc).not.toContain("crunching the numbers");

    const indicatorSrc = readFileSync(
      resolve(__dirname, "SparkWorkingIndicator.tsx"),
      "utf8",
    );
    expect(indicatorSrc).not.toContain("spark-working-pill");
    expect(indicatorSrc).not.toContain("spark-working-bar");
    expect(indicatorSrc).not.toContain("setInterval");
    expect(indicatorSrc).not.toContain("One second —");
    expect(indicatorSrc).toContain("delayMs = SLOW_LOAD_DELAY_MS");
    expect(indicatorSrc).toContain("globalThis.setTimeout");
  });

  it("renders only an sr-only polite status announcement initially while skeletons load", () => {
    const html = renderToStaticMarkup(
      <SparkWorkingIndicator label="Loading your program" />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('class="sr-only"');
    expect(html).toContain("Loading your program");
    expect(html).not.toContain("Still loading");
    expect(html).not.toContain("spark-working-pill");
    expect(html).not.toContain("spark-working-bar");
    expect(html).not.toContain("One second —");
  });

  it("shows quiet 12px 'Still loading' status once the slow-load delay elapses", () => {
    const html = renderToStaticMarkup(
      <SparkWorkingIndicator label="Loading your program" delayMs={0} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Still loading");
    expect(html).toContain("text-xs");
    expect(html).not.toContain("spark-working-pill");
    expect(html).not.toContain("spark-working-bar");
  });

  it("renders plain-language error text and optional Retry button when error is set", () => {
    const withoutRetry = renderToStaticMarkup(
      <SparkWorkingIndicator
        label="Loading recaps"
        error="Could not load recaps right now."
      />,
    );
    expect(withoutRetry).toContain('role="alert"');
    expect(withoutRetry).toContain("Could not load recaps right now.");
    expect(withoutRetry).not.toContain("Retry");
    expect(withoutRetry).not.toContain("Still loading");

    const withRetry = renderToStaticMarkup(
      <SparkWorkingIndicator
        label="Loading recaps"
        error="Could not load recaps right now."
        onRetry={() => {}}
      />,
    );
    expect(withRetry).toContain('role="alert"');
    expect(withRetry).toContain("Could not load recaps right now.");
    expect(withRetry).toContain("Retry");
  });
});
