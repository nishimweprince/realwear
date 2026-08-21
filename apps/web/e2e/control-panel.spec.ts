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

test("two portal users complete a consultation through the fake provider boundary", async ({
  browser,
  page: admin,
}) => {
  const operatorContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5174",
    permissions: ["camera", "microphone"],
  });
  const operator = await operatorContext.newPage();

  try {
    await admin.goto("/login");
    await admin.getByRole("button", { name: "Sign in" }).click();
    await expect(admin).toHaveURL(/\/$/);

    await operator.goto("/login");
    await operator
      .getByLabel("Email address")
      .fill("operator@northstar.example");
    await operator.getByRole("button", { name: "Sign in" }).click();
    await expect(operator).toHaveURL(/\/$/);

    await admin.getByRole("link", { name: "Consultations" }).click();
    await admin.getByRole("button", { name: "Start consultation" }).click();
    const composer = admin.getByRole("dialog", {
      name: "Start a consultation",
    });
    await composer.getByRole("button", { name: /screenshots/i }).click();
    await composer.getByRole("button", { name: /Jordan Lee/ }).click();
    await composer.getByRole("checkbox").check();
    await composer
      .getByRole("button", { name: "Open consultation room" })
      .click();
    await expect(admin).toHaveURL(/\/calls\/.+\/live/);

    const invitationCenter = operator.getByRole("complementary", {
      name: "Consultation invitations",
    });
    await expect(invitationCenter).toBeVisible({ timeout: 12_000 });
    await invitationCenter
      .getByRole("button", { name: "Accept & prepare" })
      .click();
    await expect(operator).toHaveURL(/\/calls\/.+\/live/);

    await admin.getByRole("button", { name: "Check devices" }).click();
    await expect(
      admin.getByText("Devices ready", { exact: true }),
    ).toBeVisible();
    await admin.getByRole("button", { name: "Join consultation" }).click();

    await operator.getByRole("button", { name: "Check devices" }).click();
    await expect(
      operator.getByText("Devices ready", { exact: true }),
    ).toBeVisible();
    await operator.getByRole("button", { name: "Join consultation" }).click();

    await expect(
      admin.getByText("active", { exact: true }).first(),
    ).toBeVisible({ timeout: 12_000 });
    await expect(admin.getByText("Jordan Lee · participant")).toBeVisible({
      timeout: 8_000,
    });
    await admin.getByRole("button", { name: "Capture still" }).click();
    await expect(
      admin.getByText("Screenshot secured in the evidence rail."),
    ).toBeVisible();
    await expect(
      admin.getByText("ready", { exact: true }).first(),
    ).toBeVisible();
    await admin.screenshot({
      path: "../../screenshots/phase-2-live-consultation.png",
      fullPage: true,
    });

    await admin.getByRole("button", { name: "End for everyone" }).click();
    await expect(
      admin.getByRole("heading", { name: "Consultation ended" }),
    ).toBeVisible();
    await expect(
      operator.getByRole("heading", { name: "Consultation ended" }),
    ).toBeVisible({ timeout: 12_000 });
  } finally {
    await operatorContext.close();
  }
});
