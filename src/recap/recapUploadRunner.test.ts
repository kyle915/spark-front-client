import { describe, expect, it, vi } from "vitest";
import { runRecapUploadBatch, safeRecapUploadFilename } from "./recapUploadRunner";

describe("runRecapUploadBatch bounded concurrency & retry reuse", () => {
  it("caps prep concurrency at 2 and PUT concurrency at 4 across a multi-photo batch", async () => {
    let activePrep = 0;
    let maxPrep = 0;
    let activePut = 0;
    let maxPut = 0;

    const tasks = Array.from({ length: 10 }, (_, i) => ({
      id: `row-${i}`,
      file: new File([`raw-${i}`], `IMG_${i}.HEIC`, { type: "image/heic" }),
    }));

    const succeeded: string[] = [];
    const result = await runRecapUploadBatch(tasks, {
      prepConcurrency: 2,
      putConcurrency: 4,
      prepareFile: async (file) => {
        activePrep += 1;
        maxPrep = Math.max(maxPrep, activePrep);
        await new Promise((r) => setTimeout(r, 8));
        activePrep -= 1;
        return new File(["jpg"], file.name.replace(/\.heic$/i, ".jpg"), {
          type: "image/jpeg",
        });
      },
      uploadPrepared: async (file, seq) => {
        activePut += 1;
        maxPut = Math.max(maxPut, activePut);
        await new Promise((r) => setTimeout(r, 14));
        activePut -= 1;
        return `recaps/uuid/${seq}-${safeRecapUploadFilename(file.name)}`;
      },
      onSucceeded: (id) => {
        succeeded.push(id);
      },
      onFailed: () => {},
    });

    expect(result).toEqual({ done: 10, failed: 0 });
    expect(maxPrep).toBeLessThanOrEqual(2);
    expect(maxPrep).toBeGreaterThan(1);
    expect(maxPut).toBeLessThanOrEqual(4);
    expect(maxPut).toBeGreaterThan(1);
    expect(succeeded).toHaveLength(10);
  });

  it("isolates failed uploads and skips re-preparing already-prepared files on retry", async () => {
    const prepareSpy = vi.fn(async (f: File) => f);
    const preparedByRow = new Map<string, File>();
    const states = new Map<string, "done" | "failed">();
    let failRow1 = true;

    const initial = [
      { id: "r-0", file: new File(["0"], "a.jpg", { type: "image/jpeg" }) },
      { id: "r-1", file: new File(["1"], "b.jpg", { type: "image/jpeg" }) },
    ];

    const first = await runRecapUploadBatch(initial, {
      prepareFile: prepareSpy,
      onPrepared: (id, pf) => {
        preparedByRow.set(id, pf);
      },
      uploadPrepared: async (f) => {
        if (f.name === "b.jpg" && failRow1) throw new Error("502 Bad Gateway");
        return `recaps/${f.name}`;
      },
      onSucceeded: (id) => states.set(id, "done"),
      onFailed: (id) => states.set(id, "failed"),
    });

    expect(first).toEqual({ done: 1, failed: 1 });
    expect(states.get("r-0")).toBe("done");
    expect(states.get("r-1")).toBe("failed");
    expect(prepareSpy).toHaveBeenCalledTimes(2);

    // Retry ONLY failed row r-1 with prepared=true:
    failRow1 = false;
    const retry = await runRecapUploadBatch(
      [{ id: "r-1", file: preparedByRow.get("r-1")!, prepared: true }],
      {
        prepareFile: prepareSpy,
        uploadPrepared: async (f) => `recaps/${f.name}`,
        onSucceeded: (id) => states.set(id, "done"),
        onFailed: (id) => states.set(id, "failed"),
      },
    );

    expect(retry).toEqual({ done: 1, failed: 0 });
    expect(states.get("r-1")).toBe("done");
    // prepareFile was NOT called again on retry!
    expect(prepareSpy).toHaveBeenCalledTimes(2);
  });
});
