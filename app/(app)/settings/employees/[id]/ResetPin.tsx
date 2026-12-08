"use client";
import { useActionState } from "react";
import { resetPin, type PinState } from "../../actions";

export function ResetPin({ id }: { id: string }) {
  const [state, action, pending] = useActionState(resetPin, { error: null } as PinState);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      {state.pin ? (
        <p className="text-lg">
          New PIN: <span className="font-heading text-3xl font-bold tracking-widest">{state.pin}</span>
          <span className="block text-sm text-muted">Shown once. Their old PIN no longer works.</span>
        </p>
      ) : (
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Resetting…" : "Reset PIN"}
        </button>
      )}
      {state.error && <p className="font-medium text-warn">{state.error}</p>}
    </form>
  );
}
