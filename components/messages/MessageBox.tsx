"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Send, Star, X } from "lucide-react";
import { createBrowser } from "@/lib/supabase/browser";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { bumpRequest, sendMessage, undoMessage } from "@/app/(app)/messages/actions";
import { findSimilar } from "@/lib/message-tags";

type StoreOpt = { id: string; name: string };
type Pic = { file: File; url: string };
type OpenReq = { id: string; store_id: string; body: string; bumps: number };

export function MessageBox({
  orgId,
  stores,
  defaultStoreId,
  openRequests = [],
}: {
  orgId: string;
  stores: StoreOpt[];
  defaultStoreId: string | null;
  openRequests?: OpenReq[];
}) {
  const router = useRouter();
  const [storeId, setStoreId] = useState(defaultStoreId ?? stores[0]?.id ?? "");
  const [body, setBody] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // Undo shows for a few seconds after Send.
  const [lastSent, setLastSent] = useState<{ id: string; body: string } | null>(null);
  useEffect(() => {
    if (!lastSent) return;
    const t = setTimeout(() => setLastSent(null), 10_000);
    return () => clearTimeout(t);
  }, [lastSent]);
  const fileRef = useRef<HTMLInputElement>(null);
  // Same thing already asked at this store? Offer ★ instead of a second message.
  const similar = body.trim().length >= 4 ? findSimilar(body, openRequests.filter((r) => r.store_id === storeId)) : null;

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const next = [...pics, ...[...files].map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 6);
    setPics(next);
    setSent(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function send() {
    if (busy) return;
    if (!body.trim() && !pics.length) {
      setError("Type a message or add a photo.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createBrowser();
      const paths: string[] = [];
      for (const p of pics) {
        const blob = await shrinkPhoto(p.file);
        const path = `${orgId}/${storeId}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from("message-photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw new Error("Photo didn't upload. Try again.");
        paths.push(path);
      }
      const res = await sendMessage({ storeId, body, photoPaths: paths });
      if (res.error) throw new Error(res.error);
      pics.forEach((p) => URL.revokeObjectURL(p.url));
      if (res.id) setLastSent({ id: res.id, body });
      setBody("");
      setPics([]);
      setSent(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card flex flex-col gap-3 p-4">
      {stores.length > 1 && (
        <label className="flex items-center gap-2 text-sm font-medium text-muted">
          Store
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)} className="field min-h-10 flex-1 text-base text-ink">
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label htmlFor="msg-body" className="sr-only">
        Message to the owner
      </label>
      <textarea
        id="msg-body"
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          setSent(false);
        }}
        rows={3}
        maxLength={1000}
        autoFocus
        placeholder="e.g. out of Marlboro Smooth, ATM not working, Coke came"
        className="field py-3 text-base"
      />
      {similar && (
        <div className="flex flex-col gap-2 rounded-xl bg-[#fffaeb] p-3">
          <p className="text-sm text-[#93370d]">
            Already asked: <span className="font-semibold">“{similar.body}”</span>
            {similar.bumps ? ` · ★ ${similar.bumps}` : ""}. Star it so the owner sees it&apos;s still needed.
          </p>
          <form action={bumpRequest}>
            <input type="hidden" name="message_id" value={similar.id} />
            <input type="hidden" name="back" value="/messages" />
            <button className="btn-secondary min-h-10 w-full gap-1.5 text-sm">
              <Star size={15} aria-hidden /> Still needed
            </button>
          </form>
        </div>
      )}
      {pics.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {pics.map((p, i) => (
            <li key={p.url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Photo ${i + 1}`} className="size-16 rounded-lg object-cover" />
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  setPics(pics.filter((x) => x !== p));
                }}
                className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-white"
              >
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <label className={`btn-secondary min-h-12 cursor-pointer gap-2 px-4 text-base ${pics.length >= 6 ? "pointer-events-none opacity-50" : ""}`}>
          <input ref={fileRef} type="file" accept="image/*" multiple className="sr-only" disabled={busy || pics.length >= 6} onChange={(e) => addPhotos(e.target.files)} />
          <Camera size={19} aria-hidden /> Photo
        </label>
        <button type="button" onClick={send} disabled={busy} className="btn-primary min-h-12 flex-1 gap-2 text-base">
          <Send size={18} aria-hidden /> {busy ? "Sending…" : "Send"}
        </button>
      </div>
      {error && <p className="font-medium text-warn">{error}</p>}
      {sent && !error && (
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium text-ok">Sent to the owner.</p>
          {lastSent && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const undo = lastSent;
                setLastSent(null);
                setBusy(true);
                const res = await undoMessage(undo.id);
                setBusy(false);
                if (res.error) setError(res.error);
                else {
                  setBody(undo.body);
                  setSent(false);
                  router.refresh();
                }
              }}
              className="min-h-10 rounded-lg px-3 font-semibold text-accent"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </section>
  );
}
