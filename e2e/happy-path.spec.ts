import { expect, test, type Page } from "@playwright/test";

// The Dec 7 close at Derry #43, done by Lee (shift lead) on a phone.
// Needs the demo data (supabase/seed_dec7_demo.sql) and no open Derry close.
// By default it stops at the result screen; set E2E_SUBMIT=1 to submit (this advances the
// demo store, so the next run would start from the new ticket numbers).

const BINS: Record<number, number> = {
  1: 27, 5: 27, 8: 43, 9: 44, 11: 12, 24: 52, 25: 50, 26: 78, 33: 103,
  10: 39, 12: 32, 17: 59, 18: 70, 27: 54, 28: 61, 29: 119, 30: 97, 31: 75, 36: 249, 37: 179, 38: 209,
};

async function next(page: Page) {
  await page.getByRole("button", { name: /^(Next|See result)$/ }).click();
}

test("cashier closes the Dec 7 shift and sees lottery short $30", async ({ page }) => {
  await page.goto("/login");
  await page.locator('input[name="id"]').fill("lead@counter.demo");
  await page.locator('input[name="pin"]').fill("200200");
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole("heading", { name: /^Hi, Lee/ })).toBeVisible();

  const clockIn = page.getByRole("button", { name: /^Clock in/ });
  if (await clockIn.isVisible()) {
    const derry = page.getByText(/Derry$/).first();
    if (await page.getByRole("radiogroup").isVisible()) await derry.click();
    await clockIn.click();
    await expect(page.getByText("Clocked in.")).toBeVisible();
  }
  await page.getByRole("button", { name: /Close my shift|Continue close/ }).click();

  // A rerun continues the open draft wherever it stopped; start from step 1.
  await page.waitForURL(/\/close\/[^/]+\/[a-z]+/);
  if (!page.url().endsWith("/pos")) await page.goto(page.url().replace(/\/[a-z]+(\?.*)?$/, "/pos"));

  // 1. Till report
  await expect(page.getByRole("heading", { name: "Till report" })).toBeVisible();
  const money = { pos_scratch: "218.00", pos_online: "102.00", pos_payouts: "30.00", pos_cash_sales: "674.78", begin_till: "166.65", terminal_online: "102.00", terminal_payouts: "30.00" };
  for (const [name, v] of Object.entries(money)) await page.locator(`input[name="${name}"]`).fill(v);
  await next(page);

  // 2. Bins: only the ones that sold
  await expect(page.getByRole("heading", { name: "Lottery bins" })).toBeVisible();
  for (const [bin, now] of Object.entries(BINS)) {
    await page.locator("button", { has: page.locator("span", { hasText: new RegExp(`^${bin}$`) }) }).first().click();
    await page.getByLabel("Now at #").fill(String(now));
  }
  await next(page);

  // 3. Cash
  await expect(page.getByRole("heading", { name: "Cash" })).toBeVisible();
  await page.locator('input[name="drop_amount"]').first().fill("517.00");
  await page.locator('input[name="drop_time"]').first().fill("22:46");
  // Change safe counts from the paper sheet (rolls/bundles).
  for (const [k, v] of Object.entries({ "1c": 0, "5c": 5, "10c": 5, "25c": 10, "1": 0, "5": 3, "10": 2 }))
    await page.locator(`input[name="cs_${k}"]`).fill(String(v));
  await page.locator('input[name="counted_drawer"]').fill("324.43");
  await next(page);

  // 4. Cartons
  await expect(page.getByRole("heading", { name: "Cartons" })).toBeVisible();
  for (const input of await page.locator('input[name^="remaining_"]').all()) await input.fill("1");
  await next(page);

  // 5. Closing checklist
  await expect(page.getByRole("heading", { name: "Closing checklist" })).toBeVisible();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await next(page);

  // 6. Photos (optional), then the result
  await expect(page.getByRole("heading", { name: "Photos" })).toBeVisible();
  await next(page);

  await expect(page.getByText("Lottery short $30.00 — check bins 8 and 25", { exact: true })).toBeVisible();
  await expect(page.getByText(/bins? 8 and 25/i).first()).toBeVisible();
  await page.screenshot({ path: "test-results/result.png", fullPage: true });

  if (process.env.E2E_SUBMIT === "1") {
    await page.getByRole("textbox").fill("Bin 8 went up a ticket, recounted. Short $30, probably a missed $30 ticket.");
    await page.getByRole("button", { name: /Submit with note/ }).click();
    await expect(page.getByText(/^Submitted/)).toBeVisible();
  }
});
