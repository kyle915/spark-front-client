import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

const MAYA = "QW1iYXNzYWRvclR5cGU6MTAx";
const DEVON = "QW1iYXNzYWRvclR5cGU6MTAy";
const profileOf = (uuid: unknown) => ({
  ambassadorProfileDetail: {
    ambassador: { id: uuid === "ba-102" ? DEVON : MAYA },
    fullName: uuid === "ba-102" ? "Devon Carter" : "Maya Lin",
    email: uuid === "ba-102" ? "devon.carter@talent.example" : "maya.lin@talent.example",
    phone: "(512) 555-0142",
    bio: null, college: null, inCollege: false, headshotUrl: null, resumeUrl: null,
    ratingAverage: 4.9, ratingCount: 3, jobsCount: 7,
    onTimeRate: null, reliabilityScore: null, reliabilityLabel: null,
    completedShifts: 7, droppedShifts: 0, claimedShifts: 7,
    brandCertifications: [], photos: [], gigHistory: [],
  },
});
const when = "2026-12-20 18:43:44.984703+00:00";
const ASK = {
  notes: "TalentPoolsAndNotesQueriesNotesReviewsQuery",
  times: "TalentPoolsAndNotesQueriesAvailabilityQuery",
  papers: "ComplianceDocumentsQueriesAmbassadorDocsQuery",
};

/** Opens one ambassador's profile. `failing` can change while it is open. */
async function openProfile(page: Page, ...names: string[]) {
  const failing = new Set(names);
  const notes = [
    { id: "note-1", uuid: "n1", note: "Brings a cooler", createdAt: when, updatedAt: when },
    { id: "note-2", uuid: "n2", note: "Prefers mornings", createdAt: when, updatedAt: when },
  ];
  const reviews = [{ id: "review-1", uuid: "r1", score: 5, review: "On time", createdAt: when }];
  const sent: { name: string; variables: Record<string, unknown> }[] = [];
  const rows = (list: object[]) => ({ edges: list.map((node) => ({ node })) });
  const drop = (list: { id: string }[], id: unknown) => {
    const at = list.findIndex((row) => row.id === id);
    if (at >= 0) list.splice(at, 1);
    return { success: true, message: "Deleted." };
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona: "admin-multi" });
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.route(/graphql$/, async (route) => {
    const asked = route.request().postDataJSON() as {
      operationName?: string;
      query?: string;
      variables?: { input?: Record<string, unknown>; ambassadorId?: string; ambassadorUuid?: string };
    } | null;
    const name = asked?.operationName ?? "";
    const input = asked?.variables?.input ?? {};
    // Asked by id first, then in full if the server does not know the id.
    if (/Query$/.test(name) ? !asked?.query : asked) sent.push({ name, variables: asked?.variables ?? {} });
    // What the server answers when a field that must have a value fails.
    if (failing.has(name)) {
      return route.fulfill({ json: { data: null, errors: [{ message: "Something went wrong" }] } });
    }
    const answers: Record<string, () => unknown> = {
      AmbassadorProfileDetailQuery: () => profileOf(asked?.variables?.ambassadorUuid),
      [ASK.notes]: () =>
        asked?.variables?.ambassadorId === DEVON
          ? { ambassadorNotes: rows([]), ambassadorReviews: rows([]) }
          : { ambassadorNotes: rows(notes), ambassadorReviews: rows(reviews) },
      [ASK.times]: () => ({ ambassadorAvailability: [] }),
      [ASK.papers]: () => ({ ambassadorDocuments: [] }),
      TalentPoolsAndNotesMutationsDeleteNoteMutation: () => ({ deleteAmbassadorNote: drop(notes, input.noteId) }),
      TalentPoolsAndNotesMutationsDeleteReviewMutation: () => ({ deleteAmbassadorReview: drop(reviews, input.reviewId) }),
    };
    return answers[name] ? route.fulfill({ json: { data: answers[name]() } }) : route.fallback();
  });
  await page.goto("/talent", { waitUntil: "domcontentloaded" });
  await page.getByText("Maya Lin").first().click({ timeout: 20_000 });
  const profile = page.getByRole("dialog").filter({ hasText: "maya.lin@talent.example" });
  await expect(profile).toBeVisible();
  return { failing, profile, asked: (name: string) => sent.filter((one) => one.name === name) };
}

test("an ambassador's notes and reviews open, and deleting one asks first", async ({ page }) => {
  const { profile, asked } = await openProfile(page);
  await expect(profile.getByText("Brings a cooler")).toBeVisible();
  await expect(profile.getByText("On time", { exact: true })).toBeVisible();
  await expect(profile.getByText("Invalid Date")).toHaveCount(0);
  expect(asked(ASK.notes)[0]?.variables).toMatchObject({ ambassadorId: MAYA });

  const deleteNote = "TalentPoolsAndNotesMutationsDeleteNoteMutation";
  await profile.getByRole("button", { name: "Delete note" }).first().click();
  const question = page.getByRole("dialog", { name: "Delete this note?" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  await expect(profile.getByText("Brings a cooler")).toBeVisible();
  expect(asked(deleteNote)).toHaveLength(0);

  await profile.getByRole("button", { name: "Delete note" }).first().click();
  await question.getByRole("button", { name: "Delete note" }).click({ delay: 1500 });
  await expect(profile.getByText("Brings a cooler")).toHaveCount(0);
  await expect(profile.getByText("Prefers mornings")).toBeVisible();
  expect(asked(deleteNote).map((one) => one.variables)).toEqual([{ input: { noteId: "note-1" } }]);

  await profile.getByRole("button", { name: "Delete review" }).click();
  await page
    .getByRole("dialog", { name: "Delete this review?" })
    .getByRole("button", { name: "Delete review" })
    .click({ delay: 1500 });
  await expect(profile.getByText("On time", { exact: true })).toHaveCount(0);
  expect(asked("TalentPoolsAndNotesMutationsDeleteReviewMutation").map((one) => one.variables)).toEqual([
    { input: { reviewId: "review-1" } },
  ]);
});

test("nothing half done follows to the next ambassador", async ({ page }) => {
  const { profile, asked } = await openProfile(page);
  await profile.getByPlaceholder(/Add private ops note/).fill("Maya was late twice");
  await profile.getByRole("button", { name: "Delete note" }).first().click();
  const question = page.getByRole("dialog", { name: "Delete this note?" });
  await expect(question).toBeVisible();

  // What the Jump box does: another person's address, without a new page.
  await page.evaluate(() => {
    history.pushState({}, "", "/talent?ba=ba-102");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  const next = page.getByRole("dialog").filter({ hasText: "devon.carter@talent.example" });
  await expect(next.getByText("Internal ops notes · 0")).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(next.getByPlaceholder(/Add private ops note/)).toHaveValue("");
  expect(asked("TalentPoolsAndNotesMutationsDeleteNoteMutation")).toHaveLength(0);
});

for (const [what, name, back] of [
  ["Notes and reviews", ASK.notes, "Brings a cooler"],
  ["Availability", ASK.times, "Availability & blackouts"],
  ["Credentials", ASK.papers, "Compliance credentials"],
] as const) {
  test(`the profile stays when ${what.toLowerCase()} cannot load`, async ({ page }) => {
    const { failing, profile, asked } = await openProfile(page, name);
    const missed = profile.getByText(`${what} did not load.`);
    await expect(missed).toBeVisible();
    await expect(profile.getByText("maya.lin@talent.example")).toBeVisible();
    await expect(page.getByText("This section couldn't load.")).toHaveCount(0);

    const before = asked(name).length;
    await profile.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => asked(name).length).toBeGreaterThan(before);
    await expect(missed).toBeVisible();

    failing.clear();
    await profile.getByRole("button", { name: "Try again" }).click();
    await expect(missed).toHaveCount(0);
    await expect(profile.getByText(new RegExp(back, "i")).first()).toBeVisible();
  });
}
