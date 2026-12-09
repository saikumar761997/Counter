import { redirect } from "next/navigation";

/** Tonight became the Now screen. Old links and home-screen bookmarks land there. */
export default async function TonightPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const qs = new URLSearchParams(await searchParams).toString();
  redirect(`/now${qs ? `?${qs}` : ""}`);
}
