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

test("operator pairs, calls, and controls a headset with wearer custody", async ({
  page,
  request,
}) => {
  const apiOrigin = "http://127.0.0.1:3001/api/v1";
  const login = await request.post(`${apiOrigin}/auth/login`, {
    data: {
      organizationSlug: "northstar",
      email: "admin@northstar.example",
      password: "ChangeMe123!",
    },
  });
  expect(login.ok()).toBeTruthy();
  const adminSession = (await login.json()) as { accessToken: string };
  const adminHeaders = {
    Authorization: `Bearer ${adminSession.accessToken}`,
  };
  const suffix = Date.now().toString().slice(-7);
  const contactResponse = await request.post(`${apiOrigin}/contacts`, {
    headers: adminHeaders,
    data: { displayName: `Playwright wearer ${suffix}` },
  });
  expect(contactResponse.ok()).toBeTruthy();
  const contact = (await contactResponse.json()) as { id: string };
  const deviceResponse = await request.post(`${apiOrigin}/devices`, {
    headers: adminHeaders,
    data: {
      contactId: contact.id,
      label: `Playwright HMT ${suffix}`,
      type: "realwear",
      identifier: `RW-PW-${suffix}`,
    },
  });
  expect(deviceResponse.ok()).toBeTruthy();
  const unprovisioned = (await deviceResponse.json()) as {
    id: string;
    label: string;
    identifier: string;
  };

  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Devices", exact: true }).click();
  await page
    .getByRole("button", { name: `Pair ${unprovisioned.label}` })
    .click();
  const codeText = await page.locator(".font-mono").textContent();
  const code = codeText!.replace(/\D/g, "");
  expect(code).toHaveLength(6);
  const pair = await request.post(`${apiOrigin}/device-auth/pair`, {
    data: {
      organizationSlug: "northstar",
      identifier: unprovisioned.identifier,
      code,
      appVersion: "playwright-1.0",
    },
  });
  expect(pair.ok()).toBeTruthy();
  const pairedSession = (await pair.json()) as { accessToken: string };
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  const deviceHeaders = {
    Authorization: `Bearer ${pairedSession.accessToken}`,
  };

  await page.getByRole("link", { name: "Consultations" }).click();
  await page.getByRole("button", { name: "Start consultation" }).click();
  const composer = page.getByRole("dialog", { name: "Start a consultation" });
  await composer.getByRole("button", { name: "Devices" }).click();
  await composer
    .getByRole("button", { name: new RegExp(unprovisioned.label) })
    .click();
  await composer.getByRole("checkbox").check();
  await composer
    .getByRole("button", { name: "Open consultation room" })
    .click();
  await expect(page).toHaveURL(/\/calls\/(.+)\/live/);
  const callId = page.url().match(/\/calls\/([^/]+)\/live/)![1];

  await request.post(
    `${apiOrigin}/device/calls/${callId}/invitations/respond`,
    {
      headers: deviceHeaders,
      data: { response: "accept" },
    },
  );
  const deviceJoin = await request.post(
    `${apiOrigin}/device/calls/${callId}/join`,
    {
      headers: deviceHeaders,
      data: {},
    },
  );
  expect(deviceJoin.ok()).toBeTruthy();

  await page.getByRole("button", { name: "Check devices" }).click();
  await page.getByRole("button", { name: "Join consultation" }).click();
  await expect(
    page.getByText(`${unprovisioned.label} · participant`),
  ).toBeVisible({
    timeout: 12_000,
  });
  await page.getByRole("button", { name: "Request wearer control" }).click();
  await expect(
    page.getByText(/requested control; the wearer has not granted it/i),
  ).toBeVisible();

  const grantsResponse = await request.get(
    `${apiOrigin}/calls/${callId}/control-grants`,
    { headers: adminHeaders },
  );
  const grants = (await grantsResponse.json()) as { id: string }[];
  const grantId = grants[0].id;
  const wearerGrant = await request.post(
    `${apiOrigin}/device/control-grants/${grantId}/grant`,
    {
      headers: deviceHeaders,
      data: { actions: ["zoom", "torch", "capture"] },
    },
  );
  expect(wearerGrant.ok()).toBeTruthy();
  await expect(page.getByText(/wearer granted .* custody/i)).toBeVisible({
    timeout: 8_000,
  });
  await page.getByRole("button", { name: "Zoom in" }).click();
  const confirm = await request.post(
    `${apiOrigin}/device/control-grants/${grantId}/actions/confirm`,
    {
      headers: deviceHeaders,
      data: {
        seq: 1,
        action: "zoom",
        args: { level: 1.5 },
        result: { level: 1.5 },
      },
    },
  );
  expect(confirm.ok()).toBeTruthy();
  await expect(page.getByText(/holds active camera custody/i)).toBeVisible({
    timeout: 8_000,
  });
  await request.post(`${apiOrigin}/device/control-grants/${grantId}/revoke`, {
    headers: deviceHeaders,
    data: {},
  });
  await expect(page.getByText("Control revoked", { exact: true })).toBeVisible({
    timeout: 8_000,
  });
});
