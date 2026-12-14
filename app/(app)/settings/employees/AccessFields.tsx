"use client";
import { useState } from "react";
import type { Store } from "@/lib/data";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/roles";

/** Role, home store and store access, reacting to each other as you pick. */
export function AccessFields({
  stores,
  role: initialRole,
  home: initialHome,
  allowed,
  manages,
  isOwner,
  canMakeOwner = isOwner,
}: {
  stores: Store[];
  role: Role;
  home: string | null;
  allowed: string[];
  manages: string[];
  /** Owner or HR: every role, managed stores. */
  isOwner: boolean;
  /** Only the owner can make someone an owner. */
  canMakeOwner?: boolean;
}) {
  const [role, setRole] = useState<Role>(initialRole);
  const [home, setHome] = useState(initialHome ?? "");
  const roles = isOwner ? ROLES.filter((r) => r !== "owner" || canMakeOwner || initialRole === "owner") : (["cashier", "shift_lead"] as const);
  const label = (s: Store) => `${s.number ? `#${s.number} ` : ""}${s.name}`;
  const others = stores.filter((s) => s.id !== home);

  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Role</span>
        <select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="field bg-white">
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Home store</span>
        <select name="home_store_id" required value={home} onChange={(e) => setHome(e.target.value)} className="field bg-white">
          <option value="" disabled>
            Pick a store
          </option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {label(s)}
            </option>
          ))}
        </select>
      </label>
      {others.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 text-sm font-medium">Also allowed to work at</legend>
          {others.map((s) => (
            <label key={s.id} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="allowed" value={s.id} defaultChecked={allowed.includes(s.id)} className="size-6 accent-accent" />
              <span>{label(s)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {isOwner && role === "manager" && (
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 text-sm font-medium">Manages</legend>
          {stores.map((s) => (
            <label key={s.id} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="manages" value={s.id} defaultChecked={manages.includes(s.id)} className="size-6 accent-accent" />
              <span>{label(s)}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
