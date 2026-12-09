import { describe, expect, it } from "vitest";
import { changeSafeValue } from "@/lib/change-safe";

describe("change safe", () => {
  it("values the paper sheet's counts with default roll/bundle sizes", () => {
    // 1¢: 0, 5¢: 5, 10¢: 5, 25¢: 10, $1: 0, $5: 3, $10: 2
    const counts = { "1c": 0, "5c": 5, "10c": 5, "25c": 10, "1": 0, "5": 3, "10": 2 };
    expect(changeSafeValue(counts)).toBe(5 * 200 + 5 * 500 + 10 * 1000 + 3 * 12500 + 2 * 25000);
  });
  it("uses the store's own sizes and treats blanks as zero", () => {
    expect(changeSafeValue({ "25c": 2 }, { "25c": 1000, "5": 50000 })).toBe(2000);
    expect(changeSafeValue({ "5": 1 }, { "5": 50000 })).toBe(50000);
  });
});
