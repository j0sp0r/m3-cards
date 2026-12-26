import { describe, expect, it } from "vitest";
import { dueLabel, parseDue, sortByDue } from "./todo-due";
import type { TodoItem } from "./ha-todo";

const item = (uid: string, due?: string): TodoItem => ({ uid, summary: uid, status: "needs_action", due });
const NOW = new Date(2026, 11, 26, 12, 0);
const label = (due: string, language = "de") => dueLabel(parseDue(due)!, NOW, language);

describe("due dates", () => {
  it("a day is due at its end, in local time", () => {
    const due = parseDue("2026-12-26")!;
    expect(due.allDay).toBe(true);
    expect(due.at.getDate()).toBe(26);
    expect(due.at > NOW).toBe(true);
  });
  it("nothing readable is no date", () => {
    expect(parseDue(undefined)).toBeUndefined();
    expect(parseDue("soon")).toBeUndefined();
  });
  it("earliest first, the undated behind in the list's order", () => {
    const sorted = sortByDue([item("a"), item("b", "2027-01-02"), item("c"), item("d", "2026-12-20")]);
    expect(sorted.map((i) => i.uid)).toEqual(["d", "b", "a", "c"]);
  });
  it("names the days around today, writes the others", () => {
    expect(label("2026-12-26")).toBe("heute");
    expect(label("2026-12-27")).toBe("morgen");
    expect(label("2026-12-25", "en")).toBe("yesterday");
    expect(label("2026-12-28")).toBe("28.12.");
    expect(label("2028-03-01")).toContain("2028");
  });
  it("a moment has its time", () => {
    expect(label("2026-12-27T18:00:00")).toMatch(/^morgen, 18:00/);
  });
});
