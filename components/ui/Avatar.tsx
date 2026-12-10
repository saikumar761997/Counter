import { avatarColors, initials } from "@/lib/now";

export function Avatar({ id, name, size = "size-9 text-[13px]" }: { id: string; name: string; size?: string }) {
  const c = avatarColors(id);
  return (
    <span className={`grid shrink-0 place-items-center rounded-full font-semibold ${size}`} style={{ background: c.bg, color: c.fg }}>
      {initials(name)}
    </span>
  );
}
