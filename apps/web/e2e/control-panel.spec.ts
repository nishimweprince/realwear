import { expect, test, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";
import { Client } from "pg";
import * as OTPAuth from "otpauth";

async function signIn(
  page: Page,
  email = "admin@northstar.example",
  password = "ChangeMe123!",
  workspace = "northstar",
) {
  await page.goto("/login");
  await page.getByLabel("Workspace").fill(workspace);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
}

test("administrator can complete contact CRUD and role permission onboarding", async ({
  page,
}) => {
  const suffix = Date.now().toString().slice(-7);
  const originalName = `Browser Contact ${suffix}`;
  const updatedName = `Updated Contact ${suffix}`;
  const roleName = `Browser reviewer ${suffix}`;

  await signIn(page);

  await page.getByRole("button", { name: "Contacts", exact: true }).click();
  await page.getByRole("link", { name: "All contacts", exact: true }).click();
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

  await page.getByRole("link", { name: "Roles", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Roles" })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();

  await page.getByRole("button", { name: "Add role" }).click();
  await page.getByLabel("Role name").fill(roleName);
  await page
    .getByLabel("Description")
    .fill("Reviews consultation records and supporting evidence");
  await page.getByRole("button", { name: "Create role" }).click();
  await expect(
    page.getByRole("heading", { name: "Role created" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Manage permissions" }).click();

  await expect(page).toHaveURL(/\/roles\/[^/]+\/permissions$/);
  await expect(page.getByRole("heading", { name: roleName })).toBeVisible();
  await page
    .getByPlaceholder("Search permission keys or descriptions")
    .fill("call.view");
  await page.getByLabel("Grant call.view").check();
  await page.getByRole("button", { name: "Save permissions" }).click();
  await expect(page.getByText(/unsaved change/)).not.toBeVisible();
  await page.screenshot({
    path: "../../screenshots/role-permission-ledger-desktop.png",
    fullPage: true,
  });

  await page.getByRole("link", { name: "Back to roles" }).click();
  await page.getByPlaceholder("Search roles").fill(roleName);
  await expect(page.getByText(roleName, { exact: true })).toBeVisible();
  await expect(page.getByText("1 record")).toBeVisible();
});

test("mobile navigation closes after selecting a destination", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "People" }).click();

  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("organization overview exposes responsive, accessible operational charts", async ({
  page,
}) => {
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Operational overview" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: "Consultations started, completed, and failed over time",
    }),
  ).toBeVisible();
  await expect(page.getByText("Operational pulse")).toBeVisible();
  const sevenDaySummary = page.waitForResponse(
    (response) =>
      response.url().includes("/dashboard/summary") &&
      response.url().includes("range=7d") &&
      response.ok(),
  );
  const range = page.getByLabel("Dashboard date range");
  await range.click();
  await page.getByRole("option", { name: "Last 7 days" }).click();
  await sevenDaySummary;
  await expect(range).toContainText("Last 7 days");
  await expect(
    page.getByRole("img", {
      name: "Consultations started, completed, and failed over time",
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "../../screenshots/phase-5-organization-overview-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("img", {
      name: "Consultations started, completed, and failed over time",
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "../../screenshots/phase-5-organization-overview-mobile.png",
    fullPage: true,
  });
});

test("two workspace users exchange persistent real-time messages", async ({
  browser,
  page: admin,
}) => {
  const operatorContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5174",
  });
  const operator = await operatorContext.newPage();
  const body = `Live staging update ${Date.now()}`;
  const reply = `Acknowledged ${Date.now()}`;
  const restMessageSends: string[] = [];
  for (const page of [admin, operator]) {
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        /\/messaging\/conversations\/[^/]+\/messages$/.test(request.url())
      ) {
        restMessageSends.push(request.url());
      }
    });
  }

  try {
    await Promise.all([
      signIn(admin),
      signIn(operator, "operator@northstar.example"),
    ]);
    await Promise.all([
      admin
        .getByRole("navigation", { name: "Primary navigation" })
        .getByRole("link", { name: /^Messages/ })
        .click(),
      operator
        .getByRole("navigation", { name: "Primary navigation" })
        .getByRole("link", { name: /^Messages/ })
        .click(),
    ]);
    await expect(
      admin.getByRole("heading", { name: "Messages" }),
    ).toBeVisible();
    await expect(
      operator.getByRole("heading", { name: "Messages" }),
    ).toBeVisible();
    await expect(admin.getByText("Messaging connected").first()).toBeAttached();
    await expect(
      operator.getByText("Messaging connected").first(),
    ).toBeAttached();

    await admin
      .getByRole("button", { name: /Jordan Lee/ })
      .first()
      .click();
    await operator
      .getByRole("button", { name: /Avery Morgan/ })
      .first()
      .click();

    const adminComposer = admin.getByLabel("Message Jordan Lee");
    await expect(adminComposer).toHaveAttribute("rows", "3");
    await adminComposer.fill("First line");
    await adminComposer.press("Enter");
    await expect(adminComposer).toHaveValue("First line\n");
    await adminComposer.fill(body);
    await expect(operator.getByText("Avery is typing…")).toBeVisible();
    await admin.getByRole("button", { name: "Send message" }).click();
    await expect(
      operator
        .getByRole("log", { name: "Messages in Avery Morgan" })
        .getByText(body, { exact: true }),
    ).toBeVisible({ timeout: 10_000 });

    await operator.getByLabel("Message Avery Morgan").fill(reply);
    await operator.getByRole("button", { name: "Send message" }).click();
    await expect(
      admin
        .getByRole("log", { name: "Messages in Jordan Lee" })
        .getByText(reply, { exact: true }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(admin.getByLabel("Read").last()).toBeVisible({
      timeout: 10_000,
    });
    expect(restMessageSends).toEqual([]);
    expect(
      await admin.evaluate(() => ({
        viewport: window.innerHeight,
        page: Math.max(
          document.documentElement.scrollHeight,
          document.body.scrollHeight,
        ),
      })),
    ).toEqual(
      expect.objectContaining({
        viewport: expect.any(Number),
        page: expect.any(Number),
      }),
    );
    expect(
      await admin.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollHeight,
            document.body.scrollHeight,
          ) <= window.innerHeight,
      ),
    ).toBe(true);
    await admin.screenshot({
      path: "../../screenshots/phase-5-messaging-desktop.png",
      fullPage: true,
    });

    await admin.setViewportSize({ width: 390, height: 844 });
    await expect(admin.getByLabel("Back to conversations")).toBeVisible();
    expect(
      await admin.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollHeight,
            document.body.scrollHeight,
          ) <= window.innerHeight,
      ),
    ).toBe(true);
    await admin.screenshot({
      path: "../../screenshots/phase-5-messaging-mobile.png",
      fullPage: true,
    });
  } finally {
    await operatorContext.close();
  }
});

test("an offline workspace user receives a durable message after signing in", async ({
  browser,
  page: admin,
}) => {
  const body = `Offline delivery ${Date.now()}`;
  const restMessageSends: string[] = [];
  admin.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/messaging\/conversations\/[^/]+\/messages$/.test(request.url())
    ) {
      restMessageSends.push(request.url());
    }
  });

  await signIn(admin);
  await admin
    .getByRole("navigation", { name: "Primary navigation" })
    .getByRole("link", { name: /^Messages/ })
    .click();
  await expect(admin.getByText("Messaging connected").first()).toBeAttached();
  await admin
    .getByRole("button", { name: /Jordan Lee/ })
    .first()
    .click();
  await admin.getByLabel("Message Jordan Lee").fill(body);
  await admin.getByRole("button", { name: "Send message" }).click();
  await expect(
    admin
      .getByRole("log", { name: "Messages in Jordan Lee" })
      .getByText(body, { exact: true }),
  ).toBeVisible();
  expect(restMessageSends).toEqual([]);

  const operatorContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5174",
  });
  const operator = await operatorContext.newPage();
  try {
    await signIn(operator, "operator@northstar.example");
    await operator
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("link", { name: /^Messages/ })
      .click();
    await expect(
      operator.getByText("Messaging connected").first(),
    ).toBeAttached();
    await operator
      .getByRole("button", { name: /Avery Morgan/ })
      .first()
      .click();
    await expect(
      operator
        .getByRole("log", { name: "Messages in Avery Morgan" })
        .getByText(body, { exact: true }),
    ).toBeVisible();
  } finally {
    await operatorContext.close();
  }
});

test("two portal users complete a consultation through the fake provider boundary", async ({
  browser,
  page: admin,
  request,
}) => {
  test.setTimeout(90_000);
  const apiOrigin = "http://127.0.0.1:3001/api/v1";
  const operatorContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5174",
    permissions: ["camera", "microphone"],
  });
  const operator = await operatorContext.newPage();

  try {
    const adminLoginResponse = admin.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().endsWith("/auth/login"),
    );
    await signIn(admin);
    const adminSession = (await (await adminLoginResponse).json()) as {
      accessToken: string;
    };
    await signIn(operator, "operator@northstar.example");

    await admin
      .getByRole("link", { name: "Consultations", exact: true })
      .click();
    await admin.getByRole("button", { name: "Start consultation" }).click();
    const composer = admin.getByRole("dialog", {
      name: "Start a consultation",
    });
    await composer
      .getByRole("textbox", { name: "Consultation agenda" })
      .fill("Inspect pump seal alignment");
    await composer.getByRole("button", { name: /screenshots/i }).click();
    await composer.getByRole("button", { name: /Jordan Lee/ }).click();
    await composer.getByRole("checkbox", { name: /I have confirmed/i }).check();
    await composer
      .getByRole("button", { name: "Open consultation room" })
      .click();
    await expect(admin).toHaveURL(/\/calls\/.+\/live/);
    const firstCallId = admin.url().match(/\/calls\/([^/]+)\/live/)![1];

    const invitationCenter = operator.getByRole("complementary", {
      name: "Consultation queue",
    });
    await expect(invitationCenter).toBeVisible({ timeout: 12_000 });
    await expect(
      invitationCenter.getByText("Inspect pump seal alignment"),
    ).toBeVisible();
    await invitationCenter.getByRole("button", { name: "Join" }).click();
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
    await expect(
      admin.getByText("Jordan Lee — Portal · participant"),
    ).toBeVisible({ timeout: 8_000 });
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

    await admin.getByRole("link", { name: "People" }).click();
    const activeConsultation = admin.getByRole("complementary", {
      name: "Active consultation",
    });
    await expect(activeConsultation).toBeVisible();
    await expect(
      activeConsultation.getByText("Inspect pump seal alignment"),
    ).toBeVisible();
    await activeConsultation.getByRole("button", { name: "Return" }).click();
    await expect(admin).toHaveURL(new RegExp(`/calls/${firstCallId}/live`));
    await expect(
      admin.getByText("Fake media provider connected"),
    ).toBeVisible();

    await admin.getByRole("button", { name: "Fullscreen" }).click();
    await expect(
      admin.getByRole("button", { name: "Exit fullscreen" }),
    ).toBeVisible();
    await admin.getByRole("button", { name: "Exit fullscreen" }).click();

    const headers = { Authorization: `Bearer ${adminSession.accessToken}` };
    const usersResponse = await request.get(`${apiOrigin}/users`, { headers });
    const users = (await usersResponse.json()) as {
      data: { id: string; email: string }[];
    };
    const operatorUser = users.data.find(
      (user) => user.email === "operator@northstar.example",
    )!;
    const secondCallResponse = await request.post(`${apiOrigin}/calls`, {
      headers,
      data: {
        agenda: "Confirm replacement bearing dimensions",
        mode: "audio",
        recordingMode: "off",
        consentAcknowledged: false,
        invitedUserIds: [operatorUser.id],
      },
    });
    expect(secondCallResponse.ok()).toBeTruthy();
    const secondCall = (await secondCallResponse.json()) as {
      call: { id: string };
    };
    const liveQueue = operator.getByRole("complementary", {
      name: "Consultation queue",
    });
    await expect(
      liveQueue.getByText("Confirm replacement bearing dimensions"),
    ).toBeVisible({ timeout: 12_000 });
    await liveQueue.getByRole("button", { name: "Switch" }).click();
    await expect(operator).toHaveURL(
      new RegExp(`/calls/${secondCall.call.id}/live`),
    );
    await expect(
      operator.getByRole("heading", {
        name: "Confirm replacement bearing dimensions",
      }),
    ).toBeVisible();
    await expect(
      operator.getByText("Fake media provider connected"),
    ).toBeVisible();
    await operator.screenshot({
      path: "../../screenshots/consultation-queue-switch-desktop.png",
      fullPage: true,
    });
    await operator.setViewportSize({ width: 390, height: 844 });
    await operator
      .getByRole("button", { name: /Open consultation queue, \d+ waiting/ })
      .click();
    await expect(
      operator.getByRole("dialog", { name: "Consultation queue" }),
    ).toBeVisible();
    await operator.screenshot({
      path: "../../screenshots/consultation-queue-mobile-drawer.png",
      fullPage: true,
    });
    await operator.getByRole("button", { name: "Close dialog" }).click();
    await operator.setViewportSize({ width: 1280, height: 900 });

    const endSecond = await request.post(
      `${apiOrigin}/calls/${secondCall.call.id}/end`,
      { headers, data: {} },
    );
    expect(endSecond.ok()).toBeTruthy();
    await expect(
      operator.getByRole("heading", { name: "Consultation ended" }),
    ).toBeVisible({ timeout: 12_000 });
    await operator.goto("/calls");
    const returnQueue = operator.getByRole("complementary", {
      name: "Consultation queue",
    });
    await expect(
      returnQueue.getByText("Inspect pump seal alignment"),
    ).toBeVisible({
      timeout: 12_000,
    });
    await returnQueue.getByRole("button", { name: "Rejoin" }).click();
    await expect(operator).toHaveURL(new RegExp(`/calls/${firstCallId}/live`));
    await operator.getByRole("button", { name: "Check devices" }).click();
    await operator.getByRole("button", { name: "Join consultation" }).click();
    await expect(
      operator.getByText("Fake media provider connected"),
    ).toBeVisible();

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

test("a browser-enrolled device exits immediately when the host ends for everyone", async ({
  browser,
  page: admin,
  request,
}) => {
  test.setTimeout(90_000);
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
  const label = `Browser gateway ${suffix}`;
  const contactName = `Browser wearer ${suffix}`;
  const contactResponse = await request.post(`${apiOrigin}/contacts`, {
    headers: adminHeaders,
    data: { displayName: contactName },
  });
  expect(contactResponse.ok()).toBeTruthy();
  const contact = (await contactResponse.json()) as { id: string };
  const deviceResponse = await request.post(`${apiOrigin}/devices`, {
    headers: adminHeaders,
    data: {
      contactId: contact.id,
      label,
      type: "web",
      identifier: `WEB-PW-${suffix}`,
    },
  });
  expect(deviceResponse.ok()).toBeTruthy();
  const createdDevice = (await deviceResponse.json()) as { id: string };
  const enrollmentResponse = await request.post(
    `${apiOrigin}/devices/${createdDevice.id}/provisioning-codes`,
    { headers: adminHeaders, data: {} },
  );
  expect(enrollmentResponse.ok()).toBeTruthy();
  const enrollment = (await enrollmentResponse.json()) as {
    setupUrl: string;
  };

  const deviceContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5174",
    permissions: ["camera", "microphone"],
    viewport: { width: 390, height: 844 },
  });
  const device = await deviceContext.newPage();

  try {
    await device.goto(enrollment.setupUrl);
    await expect(
      device.getByRole("heading", { name: "Set up this device" }),
    ).toBeVisible();
    await device.getByRole("button", { name: "Enroll this device" }).click();
    await expect(
      device.getByRole("heading", { name: "This device is enrolled" }),
    ).toBeVisible();

    await expect
      .poll(
        async () => {
          const response = await request.get(
            `${apiOrigin}/devices/${createdDevice.id}`,
            { headers: adminHeaders },
          );
          if (!response.ok()) return null;
          const enrolledDevice = (await response.json()) as {
            status: string;
            lastSeenAt: string | null;
          };
          return {
            status: enrolledDevice.status,
            hasLastSeenAt: Boolean(enrolledDevice.lastSeenAt),
          };
        },
        { timeout: 12_000 },
      )
      .toEqual({ status: "online", hasLastSeenAt: true });

    await signIn(admin);
    await admin
      .getByRole("link", { name: "Consultations", exact: true })
      .click();
    await admin.getByRole("button", { name: "Start consultation" }).click();
    const composer = admin.getByRole("dialog", {
      name: "Start a consultation",
    });
    await composer
      .getByRole("textbox", { name: "Consultation agenda" })
      .fill("Verify browser device shutdown");
    await composer
      .getByPlaceholder(/Search people, groups, devices/i)
      .fill(label);
    await composer
      .getByRole("button", { name: new RegExp(`^${contactName}\\b`) })
      .click();
    await composer
      .getByRole("button", { name: "Open consultation room" })
      .click();
    await expect(admin).toHaveURL(/\/calls\/(.+)\/live/);

    const incoming = device.getByRole("complementary", {
      name: "Incoming consultation call",
    });
    await expect(incoming).toBeVisible({ timeout: 12_000 });
    await expect(incoming.getByRole("timer")).toHaveText(/^\d{2}:\d{2}$/);
    await incoming.getByRole("button", { name: "Accept & prepare" }).click();
    await expect(
      device.getByRole("heading", { name: "Prepare to join" }),
    ).toBeVisible();
    await device.getByRole("button", { name: "Check devices" }).click();
    await expect(
      device.getByText("Devices ready", { exact: true }),
    ).toBeVisible();
    await device.getByRole("button", { name: "Join consultation" }).click();
    await expect(device.getByText("Fake media provider connected")).toBeVisible(
      { timeout: 12_000 },
    );

    await admin.getByRole("button", { name: "Check devices" }).click();
    await admin.getByRole("button", { name: "Join consultation" }).click();
    await expect(admin.getByText("Fake media provider connected")).toBeVisible({
      timeout: 12_000,
    });

    const endStartedAt = Date.now();
    await admin.getByRole("button", { name: "End for everyone" }).click();
    await expect(
      admin.getByRole("heading", { name: "Consultation ended" }),
    ).toBeVisible();
    await expect(
      device.getByRole("heading", { name: "This device is enrolled" }),
    ).toBeVisible({ timeout: 2_000 });
    await expect(device.getByText("Call released")).toBeVisible();
    await expect(device.getByText("Ended by the host")).toBeVisible();
    expect(Date.now() - endStartedAt).toBeLessThan(2_000);
    await device.screenshot({
      path: "../../screenshots/device-call-ended-ready-mobile.png",
      fullPage: true,
    });
  } finally {
    await deviceContext.close();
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
  const contactName = `Playwright wearer ${suffix}`;
  const contactResponse = await request.post(`${apiOrigin}/contacts`, {
    headers: adminHeaders,
    data: { displayName: contactName },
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

  await signIn(page);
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

  await page.getByRole("link", { name: "Consultations", exact: true }).click();
  await page.getByRole("button", { name: "Start consultation" }).click();
  const composer = page.getByRole("dialog", { name: "Start a consultation" });
  await composer
    .getByRole("textbox", { name: "Consultation agenda" })
    .fill("Guide wearer camera inspection");
  await composer
    .getByPlaceholder(/Search people, groups, devices/i)
    .fill(unprovisioned.label);
  await composer
    .getByRole("button", { name: new RegExp(`^${contactName}\\b`) })
    .click();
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
    page.getByText(`${contactName} — ${unprovisioned.label} · participant`),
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
  const issuedActionResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith(`/control-grants/${grantId}/actions`),
  );
  await page.getByRole("button", { name: "Zoom in" }).click();
  const issuedAction = await issuedActionResponse;
  expect(issuedAction.ok()).toBeTruthy();
  const issuedFrame = (await issuedAction.json()) as { seq: number };
  const confirm = await request.post(
    `${apiOrigin}/device/control-grants/${grantId}/actions/confirm`,
    {
      headers: deviceHeaders,
      data: {
        seq: issuedFrame.seq,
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

test("invitation, recovery, and password change each require a fresh login", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const apiOrigin = "http://127.0.0.1:3001/api/v1";
  const suffix = Date.now().toString().slice(-8);
  const email = `auth-browser-${suffix}@northstar.example`;
  const invitationPassword = "BrowserInvitation123!";
  const resetPassword = "BrowserRecovery456!";
  const changedPassword = "BrowserChanged789!";
  const adminLogin = await request.post(`${apiOrigin}/auth/login`, {
    data: {
      organizationSlug: "northstar",
      email: "admin@northstar.example",
      password: "ChangeMe123!",
    },
  });
  const admin = (await adminLogin.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${admin.accessToken}` };
  const roles = await request.get(`${apiOrigin}/roles`, { headers });
  const viewer = ((await roles.json()) as { id: string; name: string }[]).find(
    (role) => role.name === "Viewer",
  )!;
  const invitation = await request.post(`${apiOrigin}/users`, {
    headers,
    data: {
      firstName: "Browser",
      lastName: "Invitee",
      email,
      roleIds: [viewer.id],
    },
  });
  expect(invitation.ok()).toBeTruthy();
  const invitedUser = (await invitation.json()) as { id: string };
  const invitationToken = `playwright-invitation-${suffix}-opaque-value`;
  expect(
    await replaceActionDigest(
      "user_invitations",
      invitedUser.id,
      invitationToken,
    ),
  ).toBe(1);

  await page.goto(`/accept-invitation#token=${invitationToken}`);
  await expect(page).toHaveURL(/\/accept-invitation$/);
  await expect(page.getByText(email)).toBeVisible();
  await page
    .getByLabel("Create password", { exact: true })
    .fill(invitationPassword);
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill(invitationPassword);
  await page.getByRole("button", { name: "Activate account" }).click();
  await page.getByRole("link", { name: "Continue to sign in" }).click();
  await expect(page.getByLabel("Workspace")).toHaveValue("northstar");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(invitationPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(
    `/forgot-password?workspace=northstar&email=${encodeURIComponent(email)}`,
  );
  await page.getByRole("button", { name: "Send reset instructions" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  const resetToken = `playwright-recovery-${suffix}-opaque-value`;
  expect(
    await replaceActionDigest(
      "password_reset_tokens",
      invitedUser.id,
      resetToken,
    ),
  ).toBe(1);
  const resetInspection = await request.post(
    `${apiOrigin}/auth/password/reset/inspect`,
    { data: { token: resetToken } },
  );
  expect(resetInspection.ok()).toBeTruthy();
  expect(await resetInspection.json()).toEqual(
    expect.objectContaining({ state: "valid" }),
  );
  await page.goto(`/reset-password#token=${resetToken}`);
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel("New password", { exact: true }).fill(resetPassword);
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill(resetPassword);
  await page.getByRole("button", { name: "Reset password" }).click();
  await page.getByRole("link", { name: "Return to sign in" }).click();
  await expect(page.getByLabel("Workspace")).toHaveValue("northstar");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(resetPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: "Security" }).click();
  await page
    .getByLabel("Current password", { exact: true })
    .fill(resetPassword);
  await page.getByLabel("New password", { exact: true }).fill(changedPassword);
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill(changedPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Workspace").fill("northstar");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(changedPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/security$/);
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({
    path: "../../screenshots/auth-security-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "../../screenshots/auth-security-mobile.png",
    fullPage: true,
  });
});

test("auth management pages stay readable at desktop and mobile widths", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const publicPages = [
    {
      path: "/forgot-password?workspace=northstar",
      heading: "Reset your password",
      name: "forgot-password",
    },
    {
      path: "/accept-invitation#token=visual-invalid-invitation-token-value",
      heading: "This invitation cannot be used",
      name: "accept-invitation",
    },
    {
      path: "/reset-password#token=visual-invalid-recovery-token-value",
      heading: "This reset link cannot be used",
      name: "reset-password",
    },
  ];
  for (const viewport of [
    { width: 1280, height: 800, label: "desktop" },
    { width: 390, height: 844, label: "mobile" },
  ]) {
    await page.setViewportSize(viewport);
    for (const authPage of publicPages) {
      await page.goto(authPage.path);
      await expect(
        page.getByText(authPage.heading, { exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `../../screenshots/auth-${authPage.name}-${viewport.label}.png`,
        fullPage: true,
      });
    }
  }
});

test("platform owner completes MFA and governs an organization lifecycle", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await resetPlatformOwnerMfa();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/platform/login");
  await page.getByLabel("Platform email").fill("owner@fieldline.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("PlatformOwnerPassword123!");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Protect this operator account" }),
  ).toBeVisible();
  const setupKey = (await page.locator("code").textContent())!.trim();
  await page.screenshot({
    path: "../../screenshots/phase-4-platform-mfa-desktop.png",
    fullPage: true,
    mask: [page.getByTestId("platform-mfa-qr"), page.locator("code")],
    maskColor: "#e8e1da",
  });
  const totp = new OTPAuth.TOTP({
    issuer: "FIELDLINE Platform",
    label: "owner@fieldline.test",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(setupKey),
  });
  await page.getByLabel("Six-digit authenticator code").fill(totp.generate());
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Store these recovery codes" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "I stored them safely" }).click();
  await expect(
    page.getByRole("heading", { name: "Operator overview" }),
  ).toBeVisible();
  await expect(page.getByText("Active organizations")).toBeVisible();
  await expect(page.getByText("Recording ingestion")).toBeVisible();
  await page.screenshot({
    path: "../../screenshots/phase-4-platform-overview-desktop.png",
    fullPage: true,
  });

  await page.getByRole("link", { name: "Security" }).click();
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await expect(
    page.getByText("Two-factor authentication", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Change password" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Replace authenticator" }),
  ).toBeVisible();
  await expect(page.getByText("unused recovery codes")).toBeVisible();
  await page.getByRole("link", { name: "Overview" }).click();

  const suffix = Date.now().toString().slice(-8);
  const organizationName = `Platform Browser ${suffix}`;
  const organizationSlug = `platform-browser-${suffix}`;
  await page.getByRole("link", { name: "Organizations" }).click();
  await page.getByRole("link", { name: "Provision organization" }).click();
  await page.getByLabel("Organization name").fill(organizationName);
  await page.getByLabel("Workspace slug").fill(organizationSlug);
  await page.getByLabel("Admin first name").fill("Browser");
  await page.getByLabel("Admin last name").fill("Administrator");
  await page
    .getByLabel("Admin email")
    .fill(`admin-${suffix}@platform-browser.test`);
  await page
    .getByRole("button", { name: "Provision and invite admin" })
    .click();
  await expect(
    page.getByRole("heading", { name: organizationName }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Suspend organization" }).click();
  const suspension = page.getByRole("alertdialog");
  await expect(suspension).toBeVisible();
  await suspension.getByRole("button", { name: "Suspend access" }).click();
  await expect(
    page.getByText("suspended", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reactivate organization" }).click();
  await expect(page.getByText("active", { exact: true }).first()).toBeVisible();

  await page.getByRole("link", { name: "Platform people" }).click();
  await page.getByRole("button", { name: "Invite platform person" }).click();
  await page.getByLabel("First name").fill("Review");
  await page.getByLabel("Last name").fill("Auditor");
  await page.getByLabel("Email").fill(`auditor-${suffix}@fieldline.test`);
  await page.getByRole("checkbox", { name: /PlatformAuditor/ }).check();
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(
    page.getByText(`auditor-${suffix}@fieldline.test`, { exact: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Organizations" }).click();
  await page.getByRole("link", { name: organizationName, exact: true }).click();
  await page.getByRole("button", { name: "Delete organization" }).click();
  const deletion = page.getByRole("dialog", {
    name: `Delete ${organizationName}?`,
  });
  await expect(deletion).toBeVisible();
  await deletion.getByLabel("Type the workspace slug").fill(organizationSlug);
  await deletion.getByLabel("Type DELETE").fill("DELETE");
  await deletion.getByRole("button", { name: "Schedule deletion" }).click();
  await expect(
    page.getByText("Deletion pending", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "../../screenshots/phase-4-platform-lifecycle-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../screenshots/phase-4-platform-lifecycle-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open platform navigation" }).click();
  await page.getByRole("link", { name: "Operations" }).click();
  await expect(
    page.getByRole("heading", { name: "Operations and health" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

async function replaceActionDigest(
  table: "user_invitations" | "password_reset_tokens",
  userId: string,
  token: string,
) {
  const digest = createHmac(
    "sha256",
    "local-auth-token-secret-at-least-32-characters",
  )
    .update(token)
    .digest("hex");
  const database = new Client({
    connectionString:
      process.env.DATABASE_URL ??
      "postgresql://consultation:consultation@127.0.0.1:5432/consultation_test",
  });
  await database.connect();
  try {
    const result = await database.query(
      `UPDATE "${table}" SET "tokenDigest" = $1, "expiresAt" = NOW() + INTERVAL '30 minutes' WHERE "userId" = $2 AND "revokedAt" IS NULL AND ${table === "user_invitations" ? '"acceptedAt"' : '"consumedAt"'} IS NULL`,
      [digest, userId],
    );
    return result.rowCount ?? 0;
  } finally {
    await database.end();
  }
}

async function resetPlatformOwnerMfa() {
  const database = new Client({
    connectionString:
      process.env.DATABASE_URL ??
      "postgresql://consultation:consultation@127.0.0.1:5432/consultation_test",
  });
  await database.connect();
  try {
    await database.query("BEGIN");
    const owner = await database.query<{ id: string }>(
      'SELECT "id" FROM "platform_users" WHERE "email" = $1',
      ["owner@fieldline.test"],
    );
    const ownerId = owner.rows[0]?.id;
    if (!ownerId) throw new Error("Playwright platform owner is missing");
    await database.query(
      'DELETE FROM "platform_mfa_recovery_codes" WHERE "userId" = $1',
      [ownerId],
    );
    await database.query(
      'DELETE FROM "platform_mfa_challenges" WHERE "userId" = $1',
      [ownerId],
    );
    await database.query(
      'DELETE FROM "platform_refresh_sessions" WHERE "userId" = $1',
      [ownerId],
    );
    await database.query(
      'UPDATE "platform_users" SET "status" = $2, "mfaSecretEncrypted" = NULL, "mfaEnrolledAt" = NULL, "lastTotpStep" = NULL, "credentialVersion" = "credentialVersion" + 1 WHERE "id" = $1',
      [ownerId, "invited"],
    );
    await database.query("COMMIT");
  } catch (error) {
    await database.query("ROLLBACK");
    throw error;
  } finally {
    await database.end();
  }
}
