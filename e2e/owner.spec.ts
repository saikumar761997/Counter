import { expect, test } from "@playwright/test";

// Owner opens the app: lands on Now, opens a store, reads the change log and people.
// Read-only: changes nothing.
test("owner sees Now first and can read every screen", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/login");
  await page.locator('input[name="id"]').fill("owner@counter.demo");
  await page.locator('input[name="pin"]').fill("400400");
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL(/\/now/);
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ })).toBeVisible();
  await page.screenshot({ path: "test-results/owner-now.png", fullPage: true });

  await page.getByRole("link", { name: /Derry/ }).first().click();
  await expect(page).toHaveURL(/\/stores\//);
  await page.screenshot({ path: "test-results/owner-store.png", fullPage: true });

  await page.getByRole("link", { name: "People" }).click();
  await expect(page.getByRole("heading", { name: /Employees|People/ })).toBeVisible();
  await page.screenshot({ path: "test-results/owner-people.png", fullPage: true });

  await page.goto("/settings/audit");
  await expect(page.getByRole("heading", { name: "Change log" })).toBeVisible();
  await page.screenshot({ path: "test-results/owner-log.png", fullPage: true });

  await page.goto("/timesheet");
  await page.screenshot({ path: "test-results/owner-time.png", fullPage: true });
  expect(errors).toEqual([]);
});
