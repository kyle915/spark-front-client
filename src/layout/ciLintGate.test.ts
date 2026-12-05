import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");

describe("Zero-error & zero-warning ESLint CI gate", () => {
  it("enforces --max-warnings 0 in package.json lint script", () => {
    const pkg = JSON.parse(
      readFileSync(resolve(ROOT, "package.json"), "utf8"),
    ) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.lint).toBe("eslint . --max-warnings 0");
  });

  it("runs npm run lint as a blocking CI step without continue-on-error", () => {
    const ciYaml = readFileSync(
      resolve(ROOT, ".github/workflows/ci.yml"),
      "utf8",
    );
    expect(ciYaml).toContain("run: npm run lint");
    expect(ciYaml).not.toContain("continue-on-error: true");
  });
});
