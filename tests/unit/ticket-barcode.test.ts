import { describe, expect, it } from "vitest";
import { parseTicketBarcode } from "@/lib/ticket-barcode";

describe("parseTicketBarcode", () => {
  it("reads a real NH $30 ticket (1692-049271-027)", () => {
    expect(parseTicketBarcode("169204927102718075405636")).toEqual({ game: "1692", pack: "049271", ticket: 27 });
  });
  it("ignores spaces and dashes", () => {
    expect(parseTicketBarcode("16920492710271807540563 6")?.ticket).toBe(27);
  });
  it("rejects codes that aren't tickets", () => {
    expect(parseTicketBarcode("012345678905")).toBeNull();
    expect(parseTicketBarcode("abc")).toBeNull();
  });
});
