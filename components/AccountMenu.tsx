import { ROLE_LABEL, type Role } from "@/lib/roles";
import { signOut } from "@/app/login/actions";
import { Avatar } from "@/components/ui/Avatar";

/** Avatar in the page header; tap for name, role and Sign out. */
export function AccountMenu({ id, name, role }: { id: string; name: string; role: Role }) {
  return (
    <details className="relative shrink-0">
      <summary className="cursor-pointer list-none rounded-full [&::-webkit-details-marker]:hidden" aria-label="Account">
        <Avatar id={id} name={name} size="size-10 text-[14px] font-extrabold" />
      </summary>
      <div className="card absolute right-0 z-30 mt-2 w-52 p-2">
        <p className="px-3 pt-2 font-bold">{name}</p>
        <p className="px-3 pb-2 text-sm text-muted">{ROLE_LABEL[role]}</p>
        <form action={signOut}>
          <button className="btn-ghost w-full text-left text-warn">Sign out</button>
        </form>
      </div>
    </details>
  );
}
