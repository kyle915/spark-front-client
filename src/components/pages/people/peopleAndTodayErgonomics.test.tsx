import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PEOPLE_HUB_TABS } from "@/shared/sparkHubNav";
import { DefaultRmmSelector } from "./peopleRoutingControls";
import PersonRowMenu from "./PersonRowMenu";
import {
  filterRmmCandidates,
  resolvePeopleTab,
  type PersonRow,
} from "./peopleRoutingHelpers";

const SAMPLE_ROWS: PersonRow[] = [
  {
    id: "user-1",
    uuid: "uuid-1",
    name: "Maya Rivera",
    email: "maya@igniteproductions.co",
    role: "Spark Admin",
    roleSlug: "spark-admin",
    initials: "MR",
  },
  {
    id: "user-2",
    uuid: "uuid-2",
    name: "Ross Hudgens",
    email: "ross@liquid-death.com",
    role: "Client",
    roleSlug: "client",
    initials: "RH",
  },
];

describe("People & Today ergonomics", () => {
  it("verifies SparkToday.tsx does not contain 'mobile app'", () => {
    const todaySource = readFileSync(
      resolve(__dirname, "../today/SparkToday.tsx"),
      "utf8",
    );
    expect(todaySource.toLowerCase()).not.toContain("mobile app");
    expect(todaySource).not.toContain("BA · — · —");
  });

  it("puts every People section in one tab row, with one Compliance", () => {
    const peopleSource = readFileSync(
      resolve(__dirname, "./SparkPeople.tsx"),
      "utf8",
    );
    expect(peopleSource).toContain("<SparkHubTabs tabs={PEOPLE_HUB_TABS}");
    expect(peopleSource).toContain("DefaultRmmSelector");
    expect(peopleSource).toContain("Load more");
    expect(peopleSource).toContain("peopleHasMore");
    expect(peopleSource).toContain("after: endCursor");

    expect(PEOPLE_HUB_TABS.map((t) => t.to)).toEqual([
      "/people",
      "/people/compliance",
      "/talent",
      "/people?tab=leaderboard",
      "/people?tab=reliability",
      "/jobs",
      "/favorites",
      "/people?tab=routing",
    ]);
    expect(PEOPLE_HUB_TABS.filter((t) => t.label === "Compliance")).toHaveLength(1);
  });

  it("keeps Remove behind the row menu", () => {
    const html = renderToStaticMarkup(
      <PersonRowMenu name="Maya Rivera" onRemove={() => {}} />,
    );
    expect(html).toContain('aria-label="More actions for Maya Rivera"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).not.toContain("Remove");
  });

  it("resolves URL query params ?tab=routing and ?tab=notifications to the routing tab", () => {
    expect(resolvePeopleTab("")).toBe("people");
    expect(resolvePeopleTab("?tab=people")).toBe("people");
    expect(resolvePeopleTab("?tab=routing")).toBe("routing");
    expect(resolvePeopleTab("?tab=notifications")).toBe("routing");
    expect(resolvePeopleTab(new URLSearchParams("tab=routing"))).toBe(
      "routing",
    );
    expect(resolvePeopleTab(new URLSearchParams("tab=notifications"))).toBe(
      "routing",
    );
  });

  it("renders searchable Default RMM selector and shows Clear default RMM when one is set", () => {
    const htmlWithSelection = renderToStaticMarkup(
      <DefaultRmmSelector
        rows={SAMPLE_ROWS}
        selectedId="user-1"
        onSelect={() => {}}
      />,
    );
    expect(htmlWithSelection).toContain("Search RMM by name or email");
    expect(htmlWithSelection).toContain("Clear default RMM");
    expect(htmlWithSelection).toContain("Maya Rivera");

    const htmlWithoutSelection = renderToStaticMarkup(
      <DefaultRmmSelector
        rows={SAMPLE_ROWS}
        selectedId=""
        onSelect={() => {}}
      />,
    );
    expect(htmlWithoutSelection).not.toContain("Clear default RMM");
    expect(htmlWithoutSelection).toContain("— None (territory routing) —");
  });

  it("filters RMM candidates by name or email", () => {
    expect(filterRmmCandidates(SAMPLE_ROWS, "maya")).toHaveLength(1);
    expect(filterRmmCandidates(SAMPLE_ROWS, "liquid-death")).toHaveLength(1);
    expect(filterRmmCandidates(SAMPLE_ROWS, "nonexistent")).toHaveLength(0);
  });
});
