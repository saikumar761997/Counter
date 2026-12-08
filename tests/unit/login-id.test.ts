import { describe, expect, it } from "vitest";
import { isValidPin, toLoginEmail } from "@/lib/login-id";

describe("toLoginEmail", () => {
  it("keeps emails, lowercased and trimmed", () => {
    expect(toLoginEmail("  Owner@Counter.Demo ")).toBe("owner@counter.demo");
  });
  it("maps US phone formats to the same synthetic email", () => {
    const want = "+16035550101@phone.counter.app";
    expect(toLoginEmail("(603) 555-0101")).toBe(want);
    expect(toLoginEmail("603.555.0101")).toBe(want);
    expect(toLoginEmail("1 603 555 0101")).toBe(want);
    expect(toLoginEmail("+1 603-555-0101")).toBe(want);
  });
  it("rejects junk", () => {
    expect(toLoginEmail("555-0101")).toBeNull();
    expect(toLoginEmail("not an email@")).toBeNull();
  });
});

describe("isValidPin", () => {
  it("accepts exactly 6 digits", () => {
    expect(isValidPin("101101")).toBe(true);
    expect(isValidPin("10110")).toBe(false);
    expect(isValidPin("10110a")).toBe(false);
  });
});
