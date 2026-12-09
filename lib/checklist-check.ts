import type { Check } from "./close-math";

/** The closing-checklist line on the result. Skipped tasks are flagged but never unbalance a close. */
export function checklistCheck(tasks: { id: string; label: string }[], done: Set<string>): Check | null {
  if (tasks.length === 0) return null;
  const skipped = tasks.filter((t) => !done.has(t.id));
  return {
    key: "checklist",
    label: "Closing checklist",
    status: skipped.length ? "flag" : "ok",
    detail: `${tasks.length - skipped.length} of ${tasks.length} done`,
  };
}
