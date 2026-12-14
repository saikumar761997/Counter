export const ROLES = ["cashier", "shift_lead", "manager", "hr", "owner"] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { cashier: 1, shift_lead: 2, manager: 3, hr: 4, owner: 5 };

export function hasRoleAtLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}

/** Owner or HR: every store, people, schedule, hours, pay rates and payroll. */
export function isOffice(role: Role): boolean {
  return role === "owner" || role === "hr";
}

export const ROLE_LABEL: Record<Role, string> = {
  cashier: "Cashier",
  shift_lead: "Shift lead",
  manager: "Manager",
  hr: "HR",
  owner: "Owner",
};
