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
