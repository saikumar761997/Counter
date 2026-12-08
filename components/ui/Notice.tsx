export function Notice({ msg, error }: { msg?: string; error?: string }) {
  if (error)
    return (
      <p role="alert" className="rounded-xl bg-warn/10 px-4 py-3 font-medium text-warn">
        {error}
      </p>
    );
  if (msg)
    return <p className="rounded-xl bg-ok/10 px-4 py-3 font-medium text-ok">{msg}</p>;
  return null;
}

export type SP = Promise<{ msg?: string; error?: string }>;
