/**
 * Tags for messages to the owner. The cashier never picks one: the app reads the words.
 * Tags only help the owner scan the feed; a message with no tag is still a normal message.
 */
export const MESSAGE_TAGS = ["urgent", "stock", "delivery", "photo"] as const;
export type MessageTag = (typeof MESSAGE_TAGS)[number];

export const TAG_LABEL: Record<MessageTag, string> = {
  urgent: "Broken",
  stock: "Stock",
  delivery: "Delivery",
  photo: "Photo",
};

const URGENT =
  /\b(broken|broke|not working|isn'?t working|is not working|doesn'?t work|does not work|won'?t (?:work|turn on|start|open|print|read|scan)|stopped working|out of order|out of service|down|leak(?:ing|s)?|error|dead|jammed|stuck|no power|power out|not cold|not cooling)\b/i;
const STOCK = /\b(out of|running low|run out|ran out|low on|low|almost out|sold out|need(?:s|ed)? (?:more|some)?|we need|order more|reorder)\b/i;
const DELIVERY = /\b(arrived|came|come in|came in|delivery|delivered|dropped off|got here|here today|drop(?:ped)? off)\b/i;

/** Read the message and the photo count, return the owner-only tags. */
export function tagMessage(body: string, photoCount = 0): MessageTag[] {
  const text = body.toLowerCase();
  const tags: MessageTag[] = [];
  if (URGENT.test(text)) tags.push("urgent");
  // "out of order" / "out of service" mean broken, not out of stock.
  if (STOCK.test(text.replace(/out of (?:order|service)/g, ""))) tags.push("stock");
  if (DELIVERY.test(text)) tags.push("delivery");
  if (photoCount > 0) tags.push("photo");
  return tags;
}

export function isMessageTag(t: string): t is MessageTag {
  return (MESSAGE_TAGS as readonly string[]).includes(t);
}

// ---- "Already asked?" ------------------------------------------------------------------

const STOP = new Set(
  "the and for out low need needs needed more some again still please running run ran are our any have has with from this that just its it's we're were was is of to on in at a an we i im i'm".split(" "),
);

function words(text: string): string[] {
  return [...new Set(text.toLowerCase().replace(/[^a-z0-9\s']/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

/** "malboro" ≈ "marlboro", "smooth" = "smooth". */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || a.slice(0, 2) !== b.slice(0, 2)) return false;
  return editDistance(a, b) <= 2;
}

/**
 * The open request this new message most looks like, if any, so the cashier can ★ it
 * instead of sending the same thing again.
 */
export function findSimilar<T extends { body: string }>(text: string, open: T[]): T | null {
  const mine = words(text);
  if (!mine.length) return null;
  let best: { item: T; score: number } | null = null;
  for (const item of open) {
    const theirs = words(item.body);
    if (!theirs.length) continue;
    const shared = mine.filter((w) => theirs.some((t) => sameWord(w, t))).length;
    const score = shared / Math.min(mine.length, theirs.length);
    if (shared >= 1 && score >= 0.5 && (!best || score > best.score)) best = { item, score };
  }
  return best?.item ?? null;
}
