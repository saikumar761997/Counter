import { describe, expect, it } from "vitest";
import { tagMessage } from "@/lib/message-tags";

describe("tagMessage", () => {
  it("reads Sai's examples", () => {
    expect(tagMessage("im out of malboro smooth regulars")).toEqual(["stock"]);
    expect(tagMessage("the atm machine is not working")).toEqual(["urgent"]);
    expect(tagMessage("ATM down again")).toEqual(["urgent"]);
    expect(tagMessage("coke delivery arrived")).toEqual(["delivery"]);
    expect(tagMessage("Pepsi came")).toEqual(["delivery"]);
    expect(tagMessage("customer asking for Juul pods")).toEqual([]);
    expect(tagMessage("", 2)).toEqual(["photo"]);
    expect(tagMessage("job application", 1)).toEqual(["photo"]);
  });

  it("out of order is broken, not stock", () => {
    expect(tagMessage("pump 3 out of order")).toEqual(["urgent"]);
    expect(tagMessage("ATM not working again, says out of service")).toEqual(["urgent"]);
  });

  it("can carry more than one tag", () => {
    expect(tagMessage("cigarette delivery came, still low on Newport 100s")).toEqual(["stock", "delivery"]);
    expect(tagMessage("cooler is leaking", 1)).toEqual(["urgent", "photo"]);
  });

  it("running low / need", () => {
    expect(tagMessage("running low on coffee cups")).toEqual(["stock"]);
    expect(tagMessage("we need more lids")).toEqual(["stock"]);
  });
});

import { findSimilar } from "@/lib/message-tags";

describe("findSimilar", () => {
  const open = [
    { id: 1, body: "out of Marlboro Smooth regulars" },
    { id: 2, body: "ATM not working" },
    { id: 3, body: "Coke came" },
  ];
  it("finds the same ask even when spelled differently", () => {
    expect(findSimilar("still no malboro smooth", open)?.id).toBe(1);
    expect(findSimilar("atm down again", open)?.id).toBe(2);
  });
  it("ignores unrelated messages", () => {
    expect(findSimilar("customer wants Juul pods", open)).toBeNull();
    expect(findSimilar("out of", open)).toBeNull();
    expect(findSimilar("Marlboro Red 100s low", open)).toBeNull();
  });
});
