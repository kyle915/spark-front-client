import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReceiptAdvisoryBanners, ReceiptSpendProposal } from "./ReceiptReadFeedback";
import { PhotoBucketZone } from "./RecapPhotoStep";
import { buildCompletenessItems } from "./checkinCompleteness";
import type { Photo } from "./checkinTypes";
import { TallyPhotoCard, TallyProposal } from "./TallyPhotoCard";
import {
  RECEIPT_READ_TIMEOUT_MS,
  RECEIPT_SUBMIT_WAIT_MS,
  advisoryKindTitle,
  collectReceiptAdvisories,
  combineReceiptProposals,
  formatReceiptProposalDetail,
  isBlockingReceiptAdvisory,
  multipleReceiptPhotoIds,
  multipleReceiptsSyntheticRead,
  multipleReceiptSubmitBlock,
  parseReceiptRead,
  requestReceiptRead,
  shownReceiptProposal,
  unavailableReceiptRead,
  waitBrieflyForReceiptReads,
} from "./receiptRead";
import { readDraftPhotos, writeDraftPhotos } from "./photoDraft";
import { isExpenseReceiptBucket } from "./photoBuckets";

const base = {
  origin: "https://api.example.test",
  code: "BD-AQRACD",
  session: "tok-123",
  file: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
  contentType: "image/jpeg",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("requestReceiptRead", () => {
  it("posts the receipt image, sha256, and shift store context to receipt-read", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({
        available: true,
        proposedSpend: "42.80",
        receiptTotal: "46.29",
        brandProductSubtotal: "39.96",
        excludedNonBrandTotal: "3.49",
        excludedNonBrandCount: 1,
        merchant: "Sprouts Farmers Market",
        storeNumber: "412",
        receiptDate: "2026-10-16",
        dedupeKey: "sprouts|412|2026-10-16|46.29",
        advisories: [],
        message: "",
      }),
    );

    const result = await requestReceiptRead({
      ...base,
      sha256: "a".repeat(64),
      storeName: " Sprouts Farmers Market ",
      storeNumber: " 412 ",
      fetchImpl,
    });

    expect(result).toEqual({
      available: true,
      proposedSpend: "42.80",
      receiptTotal: "46.29",
      brandProductSubtotal: "39.96",
      excludedNonBrandTotal: "3.49",
      excludedNonBrandCount: 1,
      merchant: "Sprouts Farmers Market",
      storeNumber: "412",
      receiptDate: "2026-10-16",
      dedupeKey: "sprouts|412|2026-10-16|46.29",
      advisories: [],
      message: "",
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example.test/api/public/checkin/BD-AQRACD/receipt-read");
    expect(JSON.parse(String(init.body))).toEqual({
      session: "tok-123",
      imageBase64: "AQID",
      contentType: "image/jpeg",
      sha256: "a".repeat(64),
      storeName: "Sprouts Farmers Market",
      storeNumber: "412",
    });
  });

  it("degrades cleanly on HTTP errors, offline network failures, and timeouts", async () => {
    for (const status of [400, 401, 404, 429, 500, 503]) {
      const fetchImpl = async () => reply({ error: "boom" }, status);
      expect(await requestReceiptRead({ ...base, fetchImpl })).toEqual(
        unavailableReceiptRead(),
      );
    }
    const offline = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await requestReceiptRead({ ...base, fetchImpl: offline })).toEqual(
      unavailableReceiptRead(),
    );

    const stalled = (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });
    const started = Date.now();
    expect(
      await requestReceiptRead({ ...base, fetchImpl: stalled, timeoutMs: 25 }),
    ).toEqual(unavailableReceiptRead());
    expect(Date.now() - started).toBeLessThan(1000);
    expect(RECEIPT_READ_TIMEOUT_MS).toBe(12_000);
  });

  it("skips network requests for non-images, empty blobs, or missing sessions", async () => {
    const fetchImpl = vi.fn(async () => reply({}));
    await requestReceiptRead({ ...base, contentType: "application/pdf", fetchImpl });
    await requestReceiptRead({ ...base, file: new Blob([]), fetchImpl });
    await requestReceiptRead({ ...base, session: "", fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("preserves SHA-256 duplicate advisories even when OCR credentials are unavailable", () => {
    const parsed = parseReceiptRead({
      available: false,
      proposedSpend: null,
      advisories: [
        {
          kind: "duplicate_receipt",
          message: "This receipt photo matches one already submitted on an earlier recap.",
        },
      ],
      message: "Could not read that receipt.",
    });
    expect(parsed.available).toBe(false);
    expect(parsed.proposedSpend).toBeNull();
    expect(parsed.advisories).toEqual([
      {
        kind: "duplicate_receipt",
        message: "This receipt photo matches one already submitted on an earlier recap.",
      },
    ]);
  });
});

describe("combineReceiptProposals & shownReceiptProposal", () => {
  const receiptA = parseReceiptRead({
    available: true,
    proposedSpend: "42.80",
    receiptTotal: "46.29",
    brandProductSubtotal: "39.96",
    excludedNonBrandTotal: "3.49",
    excludedNonBrandCount: 1,
    dedupeKey: "sprouts|412|2026-10-16|46.29",
    advisories: [],
  });
  const receiptB = parseReceiptRead({
    available: true,
    proposedSpend: "10.20",
    receiptTotal: "10.20",
    brandProductSubtotal: "10.20",
    excludedNonBrandTotal: null,
    excludedNonBrandCount: 0,
    dedupeKey: "sprouts|412|2026-10-16|10.20",
    advisories: [],
  });

  it("deduplicates two photos of the same receipt and sums distinct receipts", () => {
    const sameTwice = combineReceiptProposals([
      { photoId: "p1", result: receiptA },
      { photoId: "p2", result: receiptA },
    ]);
    expect(sameTwice).toEqual({
      proposedSpend: "42.80",
      excludedNonBrandTotal: "3.49",
      excludedNonBrandCount: 1,
      receiptCount: 1,
      detail: "(excludes $3.49 non-brand item)",
      signature: "sprouts|412|2026-10-16|46.29:42.80",
    });

    const twoReceipts = combineReceiptProposals([
      { photoId: "p1", result: receiptA },
      { photoId: "p2", result: receiptB },
    ]);
    expect(twoReceipts).toEqual({
      proposedSpend: "53.00",
      excludedNonBrandTotal: "3.49",
      excludedNonBrandCount: 1,
      receiptCount: 2,
      detail: "(across 2 receipts · excludes $3.49 non-brand item)",
      signature:
        "sprouts|412|2026-10-16|46.29:42.80|sprouts|412|2026-10-16|10.20:10.20",
    });
  });

  it("excludes duplicate_receipt results from the spend proposal while keeping their advisory", () => {
    const duplicateReceipt = parseReceiptRead({
      available: true,
      proposedSpend: "42.80",
      receiptTotal: "46.29",
      dedupeKey: "dup-key-1",
      advisories: [
        {
          kind: "duplicate_receipt",
          message: "This receipt was already submitted on an earlier recap.",
        },
      ],
    });
    expect(combineReceiptProposals([{ photoId: "p1", result: duplicateReceipt }])).toBeNull();
    expect(
      combineReceiptProposals([
        { photoId: "p1", result: duplicateReceipt },
        { photoId: "p2", result: receiptB },
      ]),
    ).toEqual({
      proposedSpend: "10.20",
      excludedNonBrandTotal: null,
      excludedNonBrandCount: 0,
      receiptCount: 1,
      detail: null,
      signature: "sprouts|412|2026-10-16|10.20:10.20",
    });
    expect(collectReceiptAdvisories([duplicateReceipt, receiptB], new Set())).toHaveLength(1);
  });

  it("hides the proposal once SpendAmountInput matches or the signature is dismissed", () => {
    const proposal = combineReceiptProposals([{ photoId: "p1", result: receiptA }]);
    expect(
      shownReceiptProposal({
        proposal,
        currentValue: "",
        dismissedSignature: null,
      })?.proposedSpend,
    ).toBe("42.80");

    // Matching dollar amount ("42.80" or "42.8") hides the chip automatically.
    expect(
      shownReceiptProposal({
        proposal,
        currentValue: "42.8",
        dismissedSignature: null,
      }),
    ).toBeNull();

    // Dismissing hides that signature, but adding a second receipt surfaces the new total.
    expect(
      shownReceiptProposal({
        proposal,
        currentValue: "",
        dismissedSignature: proposal!.signature,
      }),
    ).toBeNull();
    const updated = combineReceiptProposals([
      { photoId: "p1", result: receiptA },
      { photoId: "p2", result: receiptB },
    ]);
    expect(
      shownReceiptProposal({
        proposal: updated,
        currentValue: "",
        dismissedSignature: proposal!.signature,
      })?.proposedSpend,
    ).toBe("53.00");
  });

  it("pluralizes excluded non-brand item detail cleanly", () => {
    expect(
      formatReceiptProposalDetail({
        receiptCount: 1,
        excludedNonBrandTotal: null,
        excludedNonBrandCount: 0,
      }),
    ).toBeNull();
    expect(
      formatReceiptProposalDetail({
        receiptCount: 1,
        excludedNonBrandTotal: "7.98",
        excludedNonBrandCount: 2,
      }),
    ).toBe("(excludes $7.98 non-brand items)");
  });
});

describe("ReceiptSpendProposal & ReceiptAdvisoryBanners", () => {
  it("renders TallyProposal-styled receipt spend chip with Use and Ignore controls", () => {
    const proposal = combineReceiptProposals([
      {
        photoId: "p1",
        result: parseReceiptRead({
          available: true,
          proposedSpend: "42.80",
          receiptTotal: "46.29",
          excludedNonBrandTotal: "3.49",
          excludedNonBrandCount: 1,
          dedupeKey: "k1",
          advisories: [],
        }),
      },
    ])!;
    const html = renderToStaticMarkup(
      <ReceiptSpendProposal proposal={proposal} onUse={() => {}} onDismiss={() => {}} />,
    );
    expect(html).toContain("Read from your receipt");
    expect(html).toContain("$42.80");
    expect(html).toContain("(excludes $3.49 non-brand item)");
    expect(html).toContain("Use");
    expect(html).toContain("Ignore");
    const sizes = [...html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });

  it("preserves default TallyProposal copy for tally sheet numbers", () => {
    const html = renderToStaticMarkup(
      <TallyProposal value="48" onUse={() => {}} onDismiss={() => {}} />,
    );
    expect(html).toContain("Read from your photo");
    expect(html).toContain("48");
  });

  it("renders store, date, and duplicate advisories with non-blocking dismiss", () => {
    const r1 = parseReceiptRead({
      available: true,
      proposedSpend: "24.89",
      advisories: [
        {
          kind: "store_mismatch",
          message: "This receipt says Target — make sure it matches Sprouts Farmers Market.",
        },
        {
          kind: "date_mismatch",
          message: "This receipt is dated Oct 12 — make sure it is from your Oct 16 shift.",
        },
      ],
    });
    const r2 = parseReceiptRead({
      available: false,
      advisories: [
        {
          kind: "duplicate_receipt",
          message: "This receipt was already submitted on an earlier recap.",
        },
      ],
    });
    const advisories = collectReceiptAdvisories([r1, r2], new Set());
    expect(advisories.map((a) => a.kind)).toEqual([
      "store_mismatch",
      "date_mismatch",
      "duplicate_receipt",
    ]);
    expect(advisoryKindTitle("store_mismatch")).toBe("Check receipt store");
    expect(advisoryKindTitle("date_mismatch")).toBe("Check receipt date");
    expect(advisoryKindTitle("duplicate_receipt")).toBe("Already submitted receipt");

    const html = renderToStaticMarkup(
      <ReceiptAdvisoryBanners
        readingCount={1}
        advisories={advisories}
        onDismiss={() => {}}
      />,
    );
    expect(html).toContain("Reading receipt total…");
    expect(html).toContain("Check receipt store");
    expect(html).toContain("Check receipt date");
    expect(html).toContain("Already submitted receipt");
    expect(html).toContain("Got it");
    const sizes = [...html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);

    // Dismissing one advisory hides only that banner.
    const remaining = collectReceiptAdvisories([r1, r2], new Set([advisories[0].key]));
    expect(remaining.map((a) => a.kind)).toEqual(["date_mismatch", "duplicate_receipt"]);
  });
});

describe("TallyPhotoCard Camera Roll + Camera inputs", () => {
  it("renders separate library (no capture) and camera (capture=environment) inputs", () => {
    const html = renderToStaticMarkup(
      <TallyPhotoCard
        origin="https://api.example.test"
        code="BD-AQRACD"
        session="tok-123"
        accent="#c5f546"
        includeProducts={true}
        pendingCount={0}
        onProposals={() => {}}
        onUseAll={() => {}}
      />,
    );
    expect(html).toContain("Choose from library");
    expect(html).toContain("Take photo");

    const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]);
    expect(inputs).toHaveLength(2);
    const libraryInput = inputs.find((tag) => !tag.includes("capture="));
    const cameraInput = inputs.find((tag) => tag.includes('capture="environment"'));
    expect(libraryInput).toBeDefined();
    expect(cameraInput).toBeDefined();
    expect(libraryInput).toContain('accept="image/*"');
    expect(cameraInput).toContain('accept="image/*"');
  });
});

describe("One receipt per photo submit blocker", () => {
  const multiReceipt = parseReceiptRead({
    available: true,
    proposedSpend: "17.97",
    dedupeKey: "sunoco-double",
    advisories: [
      {
        kind: "multiple_receipts",
        message:
          "This photo shows 2 receipts. Spark can only read one per photo — remove this shot and upload a separate photo for each receipt.",
        receiptCount: 2,
      },
    ],
  });

  const cleanReceipt = parseReceiptRead({
    available: true,
    proposedSpend: "14.27",
    dedupeKey: "sunoco-single",
    advisories: [],
  });

  it("never lets multiple_receipts be dismissed, excludes it from spend proposals, and renders without Got it", () => {
    expect(isBlockingReceiptAdvisory("multiple_receipts")).toBe(true);
    expect(isBlockingReceiptAdvisory("store_mismatch")).toBe(false);

    const storeSoft = parseReceiptRead({
      available: true,
      proposedSpend: "12.00",
      advisories: [
        {
          kind: "store_mismatch",
          message: "This receipt says Target — check your store.",
        },
      ],
    });
    const initial = collectReceiptAdvisories([storeSoft, multiReceipt], new Set());
    expect(initial.map((a) => a.kind)).toEqual(["multiple_receipts", "store_mismatch"]);

    // Attempting to dismiss both leaves multiple_receipts intact.
    const afterDismiss = collectReceiptAdvisories(
      [storeSoft, multiReceipt],
      new Set(initial.map((a) => a.key)),
    );
    expect(afterDismiss.map((a) => a.kind)).toEqual(["multiple_receipts"]);

    // Incomplete multi-receipt reads are excluded from combined brand spend proposals.
    expect(combineReceiptProposals([{ photoId: "p1", result: multiReceipt }])).toBeNull();
    expect(
      combineReceiptProposals([
        { photoId: "p1", result: multiReceipt },
        { photoId: "p2", result: cleanReceipt },
      ])?.proposedSpend,
    ).toBe("14.27");

    // Blocking banner renders as an alert without a "Got it" dismiss button.
    const html = renderToStaticMarkup(
      <ReceiptAdvisoryBanners
        advisories={afterDismiss}
        onDismiss={() => {}}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-receipt-blocker="multiple_receipts"');
    expect(html).toContain("One receipt per photo");
    expect(html).not.toContain("Got it");
  });

  it("blocks submit while offending photo is attached and clears once removed or offline", () => {
    const photos = [
      { id: "p-bad", category: "cat-receipts" },
      { id: "p-ok", category: "cat-receipts" },
    ];
    const reads = {
      "p-bad": multiReceipt,
      "p-ok": cleanReceipt,
    };

    const blockedIds = multipleReceiptPhotoIds(photos, reads);
    expect([...blockedIds]).toEqual(["p-bad"]);

    const block = multipleReceiptSubmitBlock(photos, reads);
    expect(block).not.toBeNull();
    expect(block?.count).toBe(1);
    expect(block?.firstCategory).toBe("cat-receipts");
    expect(block?.message).toContain("separate photo for each receipt");

    // Removing the offending photo unblocks submit immediately.
    expect(multipleReceiptSubmitBlock([photos[1]], reads)).toBeNull();
    // Offline/unavailable OCR fails open.
    expect(
      multipleReceiptSubmitBlock(photos, {
        "p-bad": unavailableReceiptRead(),
        "p-ok": unavailableReceiptRead(),
      }),
    ).toBeNull();
  });

  it("waits briefly for in-flight receipt OCR and fails open on timeout", async () => {
    let resolved = false;
    const fast = new Promise<void>((resolve) => {
      setTimeout(() => {
        resolved = true;
        resolve();
      }, 15);
    });
    await waitBrieflyForReceiptReads([fast], 500);
    expect(resolved).toBe(true);

    // Slow/hung OCR returns once timeout elapses without rejecting.
    const never = new Promise<void>(() => {});
    const start = Date.now();
    await waitBrieflyForReceiptReads([never], 25);
    expect(Date.now() - start).toBeLessThan(250);
  });

  it("keeps collapsible receipt bucket expanded with red thumbnail highlight and no Keep/Dismiss button", () => {
    const file = new File(["img"], "two-receipts.jpg", { type: "image/jpeg" });
    const photos: Photo[] = [
      {
        id: "p-bad",
        file,
        previewUrl: "blob:two-receipts",
        state: "done",
        blobName: "recaps/receipts/two.jpg",
        category: "cat-receipts",
      },
    ];
    const html = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{ id: "cat-receipts", name: "Product Receipt", helper: "", min: 1 }}
        photos={photos}
        onAdd={() => {}}
        onRemove={() => {}}
        onKeep={() => {}}
        accent="#ef5a2a"
        collapsible={true}
        blockedPhotoIds={new Set(["p-bad"])}
      />,
    );
    expect(html).not.toContain("View or edit photos");
    expect(html).toContain('data-photo-blocked="multiple_receipts"');
    expect(html).toContain("2+ receipts");
    expect(html).toContain("1 receipt per photo");
    expect(html).toContain("Retake");
    expect(html).toContain("Replace");
    expect(html).toContain("Remove");
    expect(html).not.toContain(">Keep<");
    expect(html).not.toContain("✓ Product Receipt");
  });

  it("surfaces multiple-receipts blocker in completeness checklist pointing to the receipt bucket", () => {
    const items = buildCompletenessItems({
      fields: [],
      values: {},
      buckets: [{ id: "cat-receipts", name: "Receipts", min: 1 }],
      photos: [{ category: "cat-receipts", state: "done" }],
      hasPhotoField: false,
      usedCorpoCard: false,
      storeIdentity: false,
      store: { name: "", number: "", noNumber: true },
      multipleReceiptBlock: {
        message: "One receipt per photo — remove the photo showing multiple receipts.",
        firstCategory: "cat-receipts",
      },
    });
    expect(items).toEqual([
      expect.objectContaining({
        id: "multiple-receipts",
        kind: "multiple-receipts",
        target: "bucket:cat-receipts",
      }),
    ]);
  });

  it("wires the same multi-receipt blocker on logged-in SparkRecapCreate", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/recap/SparkRecapCreate.tsx"),
      "utf8",
    );
    expect(src).toContain("readReceiptPhotoFile");
    expect(src).toContain("ensureNoMultipleReceiptBlock");
    expect(src).toContain("multipleReceiptSubmitBlock");
    expect(src).toContain("waitBrieflyForReceiptReads");
    expect(src).toContain("ReceiptAdvisoryBanners");
    expect(src).toContain("RECEIPT_PHOTO_TIP");
    expect(src).toContain('data-photo-blocked={isMultiReceipt ? "multiple_receipts" : undefined}');
  });

  it("tightens all 4 multi-receipt loopholes: 9s submit wait, blobName forwarding, draft persistence, and server 400 recovery", async () => {
    // 1. Submit wait covers backend 8s OCR deadline.
    expect(RECEIPT_SUBMIT_WAIT_MS).toBeGreaterThanOrEqual(9_000);
    expect(isExpenseReceiptBucket("Reimbursement Receipts")).toBe(true);
    expect(isExpenseReceiptBucket("Reimbursements")).toBe(true);

    // 2. requestReceiptRead forwards blobName so server caches verdicts by blobName + SHA-256.
    let sentBody: Record<string, unknown> = {};
    await requestReceiptRead({
      ...base,
      sha256: "a".repeat(64),
      blobName: "recap_files/checkin/evt-1/receipt.jpg",
      fetchImpl: async (_url, init) => {
        sentBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return reply({ available: false, advisories: [] });
      },
    });
    expect(sentBody.blobName).toBe("recap_files/checkin/evt-1/receipt.jpg");

    // 3. Draft storage preserves valid multipleReceiptsCount (>= 2) and blocks even with empty receiptReads.
    const backing = new Map<string, string>();
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };
    writeDraftPhotos(
      "BD-AQRACD",
      "tok-123",
      [
        {
          id: "p-dual",
          blobName: "recap_files/checkin/evt-1/dual.jpg",
          category: "cat-r",
          name: "dual.jpg",
          type: "image/jpeg",
          sha256: "b".repeat(64),
          multipleReceiptsCount: 2,
        },
        {
          id: "p-clean",
          blobName: "recap_files/checkin/evt-1/ok.jpg",
          category: "cat-r",
          name: "ok.jpg",
          type: "image/jpeg",
          multipleReceiptsCount: 1,
        },
      ],
      storage,
    );
    const restored = readDraftPhotos("BD-AQRACD", "tok-123", storage);
    expect(restored[0].multipleReceiptsCount).toBe(2);
    expect(restored[1].multipleReceiptsCount).toBeUndefined();

    // Even before receiptReads state populates, multipleReceiptPhotoIds & submit block catch persisted flags.
    expect(multipleReceiptPhotoIds(restored, {})).toEqual(new Set(["p-dual"]));
    const block = multipleReceiptSubmitBlock(restored, {});
    expect(block?.photoIds).toEqual(["p-dual"]);
    expect(block?.firstCategory).toBe("cat-r");

    // Synthetic read reconstructs blocking advisory cleanly.
    const syn = multipleReceiptsSyntheticRead(3);
    expect(syn.advisories[0].kind).toBe("multiple_receipts");
    expect(syn.advisories[0].receiptCount).toBe(3);

    // 4. RecapForm wires blobName, draft hydration, and server 400 multiple_receipts tile highlight.
    const formSrc = readFileSync(
      resolve(process.cwd(), "src/components/pages/checkin/RecapForm.tsx"),
      "utf8",
    );
    expect(formSrc).toContain("multipleReceiptsCount");
    expect(formSrc).toContain("multipleReceiptsSyntheticRead");
    expect(formSrc).toContain('posted.errorCode === "multiple_receipts"');
    expect(formSrc).toContain("posted.blockedBlobs");
  });
});
