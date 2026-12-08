import { requireProfile } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/roles";
import { signOut } from "../login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <header className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="font-heading text-xl font-bold">Counter</span>
        <div className="flex items-center gap-3 text-sm">
          <span>
            {me.full_name} · {ROLE_LABEL[me.role]}
          </span>
          <form action={signOut}>
            <button className="btn-ghost">Sign out</button>
          </form>
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-6 px-5 py-6">{children}</main>
    </div>
  );
}
