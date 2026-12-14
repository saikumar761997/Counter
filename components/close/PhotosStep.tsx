"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check } from "lucide-react";
import { createBrowser } from "@/lib/supabase/browser";
import { shrinkPhoto as shrink } from "@/lib/shrink-photo";

const KINDS = [
  { kind: "lottery_case", label: "Lottery case" },
  { kind: "report", label: "Printed reports" },
] as const;

export function PhotosStep({
  orgId,
  storeId,
  closeId,
  counts,
}: {
  orgId: string;
  storeId: string;
  closeId: string;
  counts: Record<string, number>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(kind: string, file: File | undefined) {
    if (!file) return;
    setBusy(kind);
    setError(null);
    try {
      const blob = await shrink(file);
      const supabase = createBrowser();
      const { data: auth } = await supabase.auth.getUser();
      const path = `${orgId}/${storeId}/${closeId}/${crypto.randomUUID()}.jpg`;
      const up = await supabase.storage.from("close-photos").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      const ins = await supabase
        .from("close_photos")
        .insert({ org_id: orgId, close_id: closeId, storage_path: path, kind, uploaded_by: auth.user?.id });
      if (ins.error) throw ins.error;
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {KINDS.map(({ kind, label }) => (
        <label key={kind} className="card flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 p-3 text-sm font-semibold active:scale-[0.98]">
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={busy !== null}
            onChange={(e) => upload(kind, e.target.files?.[0])}
          />
          {counts[kind] ? (
            <span className="grid size-9 place-items-center rounded-full bg-[#ecfdf3] text-[#079455]">
              <Check size={18} strokeWidth={2.5} aria-hidden />
            </span>
          ) : (
            <Camera size={24} className="text-[#4a4d53]" aria-hidden />
          )}
          {busy === kind ? "Uploading…" : label}
          {counts[kind] ? <span className="text-xs font-medium text-ok">{counts[kind]} added</span> : null}
        </label>
      ))}
      {error && <p className="col-span-2 font-medium text-warn">{error}</p>}
    </div>
  );
}
