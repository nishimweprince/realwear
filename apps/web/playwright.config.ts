import { defineConfig, devices } from "@playwright/test";

process.env.DATABASE_URL ??=
  process.env.PLAYWRIGHT_DATABASE_URL ??
  "postgresql://consultation:consultation@127.0.0.1:5432/consultation_test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5174",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["camera", "microphone"],
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command:
        "export JWT_ACCESS_SECRET=local-access-secret-at-least-32-characters JWT_REFRESH_SECRET=local-refresh-secret-at-least-32-characters DEVICE_JWT_SECRET=local-device-secret-at-least-32-characters AUTH_TOKEN_SECRET=local-auth-token-secret-at-least-32-characters PLATFORM_JWT_ACCESS_SECRET=local-platform-access-secret-at-least-32-characters PLATFORM_JWT_REFRESH_SECRET=local-platform-refresh-secret-at-least-32-characters PLATFORM_AUTH_TOKEN_SECRET=local-platform-token-secret-at-least-32-characters PLATFORM_MFA_ENCRYPTION_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY= PLATFORM_OWNER_EMAIL=owner@fieldline.test PLATFORM_OWNER_PASSWORD=PlatformOwnerPassword123! PLATFORM_OWNER_FIRST_NAME=Casey PLATFORM_OWNER_LAST_NAME=Owner EMAIL_PROVIDER=fake EMAIL_FROM='FIELDLINE <no-reply@fieldline.test>' APP_PUBLIC_URL=http://127.0.0.1:5174 NODE_ENV=test MEDIA_PROVIDER=fake ASSET_PROVIDER=fake PORT=3001 WEB_ORIGIN=http://127.0.0.1:5174; npm run schema:sync && npm run seed && npm run platform:bootstrap-owner && npm run start:dev",
      cwd: "../api",
      url: "http://127.0.0.1:3001/api/v1/health/ready",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command:
        "VITE_MEDIA_PROVIDER=fake VITE_API_URL=http://127.0.0.1:3001/api/v1 npm run dev -- --host 127.0.0.1 --port 5174",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
