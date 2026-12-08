import { requireProfile } from "@/lib/auth";

export default async function TonightPage() {
  await requireProfile("manager");
  return (
    <>
      <h1 className="font-heading text-2xl font-bold">Tonight</h1>
      <p className="text-muted">Store cards arrive in step 7.</p>
    </>
  );
}
