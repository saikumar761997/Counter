export const ROLES = ["cashier", "shift_lead", "manager", "owner"] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { cashier: 1, shift_lead: 2, manager: 3, owner: 4 };

export function hasRoleAtLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}

export const ROLE_LABEL: Record<Role, string> = {
  cashier: "Cashier",
  shift_lead: "Shift lead",
  manager: "Manager",
  owner: "Owner",
};
