import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { hasRoleAtLeast } from "@/lib/roles";

// Step 1 placeholder. Clock-in and "Close my shift" arrive in later steps.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const me = await requireProfile();
  const { reason } = await searchParams;
  return (
    <>
      {reason === "forbidden" && (
        <p className="text-warn font-medium">That page is for managers and owners.</p>
      )}
      <h1 className="font-heading text-2xl font-bold">Hi, {me.full_name.split(" ")[0]}</h1>
      <button className="btn-primary" disabled>
        Close my shift
      </button>
      <p className="text-sm text-muted">Clock-in and shift close are coming in the next steps.</p>
      {hasRoleAtLeast(me.role, "manager") ? (
        <Link href="/tonight" className="btn-secondary">
          Tonight
        </Link>
      ) : (
        <Link href="/tonight" className="text-sm text-muted underline">
          Try the managers-only page (should bounce you back)
        </Link>
      )}
    </>
  );
}
