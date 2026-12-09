import { LoginForm } from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-10">
      <div className="flex flex-col gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-ink font-heading text-xl font-bold text-white">C</span>
        <h1 className="font-heading text-[32px] leading-tight font-bold">Sign in to Counter</h1>
        <p className="-mt-1 text-muted">Use the email or phone number your manager set up.</p>
      </div>
      {reason === "inactive" && (
        <p className="text-warn font-medium">Your account is not active. Ask your manager.</p>
      )}
      <LoginForm />
    </main>
  );
}
