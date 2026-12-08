"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowser } from "@/lib/supabase/browser";

const KINDS = [
  { kind: "lottery_case", label: "Lottery case" },
  { kind: "report", label: "Printed reports" },
] as const;

/** Shrink to max 1600px JPEG so uploads are quick on store wifi and cheap phones. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read photo"))), "image/jpeg", 0.8),
  );
}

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
    <div className="flex flex-col gap-3">
      <p className="text-muted">Optional. Photos are kept as proof only.</p>
      {KINDS.map(({ kind, label }) => (
        <label key={kind} className="btn-secondary cursor-pointer gap-2">
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={busy !== null}
            onChange={(e) => upload(kind, e.target.files?.[0])}
          />
          {busy === kind ? "Uploading…" : `📷 ${label}`}
          {counts[kind] ? <span className="text-ok">✓ {counts[kind]}</span> : null}
        </label>
      ))}
      {error && <p className="font-medium text-warn">{error}</p>}
    </div>
  );
}
