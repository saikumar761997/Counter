import { describe, expect, it } from "vitest";
import { formatCents, parseDollars } from "@/lib/money";

describe("parseDollars", () => {
  it("parses common inputs to integer cents", () => {
    expect(parseDollars("324.43")).toBe(32443);
    expect(parseDollars("$1,024.5")).toBe(102450);
    expect(parseDollars("17")).toBe(1700);
    expect(parseDollars("0.07")).toBe(7);
    expect(parseDollars("10.")).toBe(1000);
    expect(parseDollars("-30")).toBe(-3000);
  });
  it("avoids float drift", () => {
    expect(parseDollars("674.78")).toBe(67478);
    expect(parseDollars("166.65")).toBe(16665);
  });
  it("rejects junk", () => {
    for (const s of ["", "abc", "1.234", "1.2.3", "--1"]) expect(parseDollars(s)).toBeNull();
  });
});

describe("formatCents", () => {
  it("formats", () => {
    expect(formatCents(32443)).toBe("$324.43");
    expect(formatCents(-3000)).toBe("-$30.00");
    expect(formatCents(123456789)).toBe("$1,234,567.89");
    expect(formatCents(5)).toBe("$0.05");
  });
});
