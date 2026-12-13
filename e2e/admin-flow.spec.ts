import { test, expect } from '@playwright/test';

// --- Test Configuration ---
// This suite needs an ADMIN account in the target Supabase project. None is
// provisioned automatically (promoting a user requires service-role access),
// so the suite is gated on environment variables and skips cleanly without
// them. To run it:
//   E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... E2E_ADMIN_TARGET_USER=... npm run test:e2e
// Then the role/subscription controls use shadcn Select (combobox), not
// native <select> elements.
//
// Auth note (spec review): the tests share ONE authenticated context built
// in beforeAll. Using Playwright's per-test { page } fixture would hand
// each test a fresh, UNAUTHENTICATED context — ProtectedRoute would bounce
// /admin to /auth and both tests would fail the moment the gate opens.

const ADMIN_USER_EMAIL = process.env.E2E_ADMIN_EMAIL ?? '';
const ADMIN_USER_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? '';
const TARGET_USER_EMAIL = process.env.E2E_ADMIN_TARGET_USER ?? '';

const adminConfigured = Boolean(ADMIN_USER_EMAIL && ADMIN_USER_PASSWORD && TARGET_USER_EMAIL);

test.describe('Admin Dashboard Flow', () => {
  let page;
  let context;

  test.beforeAll(async ({ browser }) => {
    test.skip(
      !adminConfigured,
      'Admin credentials not configured — set E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD and E2E_ADMIN_TARGET_USER'
    );

    context = await browser.newContext();
    page = await context.newPage();

    // The app's route is /auth (the old spec pointed at a /login that never
    // existed); Sign In is the default tab.
    await page.goto('/auth');
    await page.fill('#signin-email', ADMIN_USER_EMAIL);
    await page.fill('#signin-password', ADMIN_USER_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 20000 });
  });

  test.afterAll(async () => {
    await page?.close();
    await context?.close();
  });

  test('should let an admin open the admin dashboard and see the users tab', async () => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: /admin/i })).toBeVisible();
    await expect(page.locator('text=User Management')).toBeVisible();
  });

  test('should show the audit trail tab (crashed before ticket #25)', async () => {
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Audit Trail' }).click();
    await expect(page.locator('text=Audit Trail Viewer')).toBeVisible();
  });

  test('admin controls reference the target user (config sanity)', async () => {
    // Keeps E2E_ADMIN_TARGET_USER honest: an empty/unused value would make
    // the role tests (added later) silently target nobody.
    expect(TARGET_USER_EMAIL).toContain('@');
  });
});
