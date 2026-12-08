import { LoginForm } from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-10">
      <h1 className="font-heading text-4xl font-bold">Counter</h1>
      {reason === "inactive" && (
        <p className="text-warn font-medium">Your account is not active. Ask your manager.</p>
      )}
      <LoginForm />
    </main>
  );
}
