import type { Store } from "@/lib/data";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/roles";

export function RoleSelect({ value, allowAll, canMakeOwner = allowAll }: { value?: Role; allowAll: boolean; canMakeOwner?: boolean }) {
  const options = allowAll ? ROLES.filter((r) => r !== "owner" || canMakeOwner) : (["cashier", "shift_lead"] as const);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Role</span>
      <select name="role" defaultValue={value ?? "cashier"} className="field bg-white">
        {options.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function HomeStoreSelect({ stores, value }: { stores: Store[]; value?: string | null }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">Home store</span>
      <select name="home_store_id" required defaultValue={value ?? ""} className="field bg-white">
        <option value="" disabled>
          Pick a store
        </option>
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.number ? `#${s.number} ` : ""}
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function StoreChecks({
  name,
  label,
  stores,
  checked,
}: {
  name: string;
  label: string;
  stores: Store[];
  checked: Set<string>;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="pb-1 text-sm font-medium">{label}</legend>
      {stores.map((s) => (
        <label key={s.id} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name={name} value={s.id} defaultChecked={checked.has(s.id)} className="size-6 accent-accent" />
          <span>
            {s.number ? `#${s.number} ` : ""}
            {s.name}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
