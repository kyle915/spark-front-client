import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const role = vi.hoisted(() => ({ isAdmin: true }));
vi.mock("@/hooks/useSparkRole", () => ({ useSparkRole: () => role }));

import { ChartNoteList } from "./ChartNoteList";
import { noteLabel, notesInWeek, type ChartNote } from "./chartNotes";

const launch: ChartNote = { id: "1", date: "2026-12-06", kind: "launch", text: "Peach 12-pack" };
const other: ChartNote = { id: "2", date: "2026-12-07", kind: "other", text: "Store strike" };

describe("chart notes", () => {
  it("puts a note in the one week that holds its date", () => {
    expect(notesInWeek([launch, other], "2026-11-30")).toEqual([launch]);
    expect(notesInWeek([launch, other], "2026-12-07")).toEqual([other]);
    expect(notesInWeek([launch], "not a date")).toEqual([]);
  });

  it("names the type unless it is Other", () => {
    expect(noteLabel(launch)).toBe("Launch: Peach 12-pack, Dec 6");
    expect(noteLabel(other)).toBe("Store strike, Dec 7");
  });
});

describe("ChartNoteList", () => {
  const draw = (notes: ChartNote[]) =>
    renderToStaticMarkup(
      <ChartNoteList
        tenantId="t"
        defaultDate="2026-12-21"
        notes={notes}
        add={async () => null}
        remove={async () => null}
      />,
    );
  beforeEach(() => {
    role.isAdmin = true;
  });

  it("lets staff add and remove notes", () => {
    expect(draw([])).toContain("Add a note");
    expect(draw([launch])).toContain("Remove note: Launch: Peach 12-pack, Dec 6");
  });

  it("shows a brand the notes and no controls", () => {
    role.isAdmin = false;
    expect(draw([launch])).toContain("Launch: Peach 12-pack, Dec 6");
    expect(draw([launch])).not.toContain("<button");
    expect(draw([])).toBe("");
  });
});
