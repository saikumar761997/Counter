import { expect, it } from "vitest";
import { hasRoleAtLeast } from "@/lib/roles";

it("ranks roles cashier < shift lead < manager < owner", () => {
  expect(hasRoleAtLeast("owner", "manager")).toBe(true);
  expect(hasRoleAtLeast("manager", "manager")).toBe(true);
  expect(hasRoleAtLeast("shift_lead", "manager")).toBe(false);
  expect(hasRoleAtLeast("cashier", "shift_lead")).toBe(false);
});
