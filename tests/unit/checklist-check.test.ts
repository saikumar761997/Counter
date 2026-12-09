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
    expect(checklistCheck(tasks, new Set(["a", "b"]))).toMatchObject({ status: "ok", detail: "2 of 2 done" });
  });
  it("shows a short count when tasks are skipped", () => {
    expect(checklistCheck(tasks, new Set(["a"]))).toMatchObject({ status: "flag", detail: "1 of 2 done" });
    expect(checklistCheck(tasks, new Set())).toMatchObject({ detail: "0 of 2 done" });
  });
});
