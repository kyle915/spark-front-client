import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { resolveLoadingPhrases } from "./loadingCopy";
import { SparkWorkingIndicator } from "./SparkWorkingIndicator";

describe("SparkWorkingIndicator & contextual loading copy", () => {
  it("picks domain-specific progressive phrases starting with reassuring 'One second — …' copy", () => {
    const program = resolveLoadingPhrases("Loading your program");
    expect(program[0]).toBe("One second — crunching the numbers…");
    expect(program[1]).toContain("store activations");

    const map = resolveLoadingPhrases("Loading account map");
    expect(map[0]).toBe("One second — plotting store locations…");

    const approvals = resolveLoadingPhrases("Loading approvals");
    expect(approvals[0]).toBe("One second — pulling field recaps…");

    const schedule = resolveLoadingPhrases("Loading the month ahead");
    expect(schedule[0]).toBe("One second — lining up your schedule…");

    const voice = resolveLoadingPhrases(null, "/shelf-voice");
    expect(voice[0]).toBe("One second — reading field notes…");
  });

  it("stays visually quiet before delayMs (>0) and renders telemetry bars + status copy when delayMs is 0", () => {
    const quietHtml = renderToStaticMarkup(
      <SparkWorkingIndicator label="Loading your program" delayMs={280} />,
    );
    expect(quietHtml).toContain('class="sr-only"');
    expect(quietHtml).not.toContain("spark-working-pill");

    const activeHtml = renderToStaticMarkup(
      <SparkWorkingIndicator label="Loading your program" delayMs={0} />,
    );
    expect(activeHtml).toContain("spark-working-pill");
    expect(activeHtml).toContain("spark-working-bar-1");
    expect(activeHtml).toContain("One second — crunching the numbers…");
  });
});
