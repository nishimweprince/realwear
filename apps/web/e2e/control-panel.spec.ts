import { expect, test } from "@playwright/test";

test("administrator can complete contact CRUD", async ({ page }) => {
  const suffix = Date.now().toString().slice(-7);
  const originalName = `Browser Contact ${suffix}`;
  const updatedName = `Updated Contact ${suffix}`;

  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: "Contacts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Contacts" })).toBeVisible();

  await page.getByRole("button", { name: "Add contact" }).click();
  await page.getByLabel("Display name").fill(originalName);
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByText(originalName, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Edit ${originalName}` }).click();
  await page.getByLabel("Display name").fill(updatedName);
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByText(updatedName, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Delete ${updatedName}` }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(updatedName, { exact: true })).not.toBeVisible();
});

test("mobile navigation closes after selecting a destination", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "People" }).click();

  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});
