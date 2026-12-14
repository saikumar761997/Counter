"use client";
import Link from "next/link";
import { useActionState } from "react";
import type { Store } from "@/lib/data";
import { inviteEmployee, type InviteState } from "../../actions";
import { HomeStoreSelect, RoleSelect, StoreChecks } from "../fields";

const initial: InviteState = { error: null };

export function InviteForm({ stores, isOwner, canMakeOwner }: { stores: Store[]; isOwner: boolean; canMakeOwner: boolean }) {
  const [state, action, pending] = useActionState(inviteEmployee, initial);

  if (state.created) {
    const c = state.created;
    return (
      <div className="flex flex-col gap-4 rounded-2xl border bg-white border-ok p-5">
        <p className="font-heading text-xl font-bold text-ok">{c.name} is added ✓</p>
        <p>Give them these to sign in. The PIN is shown only once.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-lg">
          <dt className="text-muted">Login</dt>
          <dd className="font-semibold">{c.login}</dd>
          <dt className="text-muted">PIN</dt>
          <dd className="font-heading text-3xl font-bold tracking-widest">{c.pin}</dd>
        </dl>
        <Link href={`/settings/employees/${c.id}`} className="btn-secondary">Done</Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Full name</span>
        <input name="full_name" required className="field" autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Email or cell phone (their login)</span>
        <input name="login" required className="field" autoCapitalize="none" autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">6-digit PIN (leave blank to make one up for them)</span>
        <input name="pin" className="field font-heading tracking-widest" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="off" />
      </label>
      <RoleSelect allowAll={isOwner} canMakeOwner={canMakeOwner} />
      <HomeStoreSelect stores={stores} />
      <StoreChecks name="allowed" label="Also allowed to work at" stores={stores} checked={new Set()} />
      {isOwner && (
        <StoreChecks name="manages" label="Manages (only if role is Manager)" stores={stores} checked={new Set()} />
      )}
      {state.error && <p role="alert" className="font-medium text-warn">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Adding…" : "Add employee"}
      </button>
    </form>
  );
}
