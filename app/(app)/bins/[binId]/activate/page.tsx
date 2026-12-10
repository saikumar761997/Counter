import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getBin } from "@/lib/bins";
import { getStore } from "@/lib/data";
import { formatCents } from "@/lib/money";
import { ActivateForm } from "./ActivateForm";

export default async function ActivatePage({
  params,
  searchParams,
}: {
  params: Promise<{ binId: string }>;
  searchParams: Promise<{ close?: string }>;
}) {
  await requireProfile("shift_lead");
  const { binId } = await params;
  const { close } = await searchParams;
  const bin = await getBin(binId);
  if (!bin) notFound();
  const store = await getStore(bin.store_id);

  return (
    <>
      <Link href={close ? `/close/${close}/bins` : `/bins?store=${bin.store_id}`} className="text-sm text-accent">
        ← {close ? "Back to the close" : "Bins"}
      </Link>
      <h1 className="font-heading text-[28px] leading-tight font-bold">
        New pack · Bin {bin.bin_no}
        <span className="block text-base font-normal text-muted">{store?.name}</span>
      </h1>
      {bin.pack && (
        <p className="rounded-xl bg-canvas px-4 py-3">
          Now: {bin.pack.game_name} · {formatCents(bin.pack.price_cents)} · next ticket #{bin.pack.last_counted_ticket}
        </p>
      )}
      <ActivateForm
        binId={bin.id}
        hasOldPack={Boolean(bin.pack)}
        defaultPrice={bin.pack ? bin.pack.price_cents / 100 : bin.price_cents ? bin.price_cents / 100 : null}
        defaultName={bin.pack ? "" : (bin.game_name ?? "")}
        closeId={close}
      />
    </>
  );
}
