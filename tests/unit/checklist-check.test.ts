import { describe, expect, it } from "vitest";
import { checklistCheck } from "@/lib/checklist-check";

const tasks = [
  { id: "a", label: "Lock back door" },
  { id: "b", label: "Empty coffee pots" },
];

describe("checklistCheck", () => {
  it("is absent when the store has no closing tasks", () => {
    expect(checklistCheck([], new Set())).toBeNull();
  });
  it("is ok when everything is ticked", () => {
    expect(checklistCheck(tasks, new Set(["a", "b"]))).toMatchObject({ status: "ok", detail: "All 2 done" });
  });
  it("names skipped tasks", () => {
    expect(checklistCheck(tasks, new Set(["a"]))).toMatchObject({
      status: "flag",
      detail: "1 of 2 done. Skipped: Empty coffee pots",
    });
  });
});
