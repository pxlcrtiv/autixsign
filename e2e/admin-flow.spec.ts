import { test, expect } from '@playwright/test';

// --- Test Configuration ---
// This suite needs an ADMIN account in the target Supabase project. None is
// provisioned automatically (promoting a user requires service-role access),
// so the suite is gated on environment variables and skips cleanly without
// them. To run it:
//   E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... npm run test:e2e
// Then the role/subscription controls use shadcn Select (combobox), not
// native <select> elements.

const ADMIN_USER_EMAIL = process.env.E2E_ADMIN_EMAIL ?? '';
const ADMIN_USER_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? '';
const TARGET_USER_EMAIL = process.env.E2E_ADMIN_TARGET_USER ?? '';

const adminConfigured = Boolean(ADMIN_USER_EMAIL && ADMIN_USER_PASSWORD && TARGET_USER_EMAIL);

test.describe('Admin Dashboard Flow', () => {
  test.beforeAll(async ({ browser }) => {
    test.skip(
      !adminConfigured,
      'Admin credentials not configured — set E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD and E2E_ADMIN_TARGET_USER'
    );

    const page = await browser.newPage();
    // The app's route is /auth (the old spec pointed at a /login that never existed)
    await page.goto('/auth');
    await page.getByRole('tab', { name: 'Sign In' }).click();
    await page.fill('#signin-email', ADMIN_USER_EMAIL);
    await page.fill('#signin-password', ADMIN_USER_PASSWORD);
    await page.click('button:has-text("Sign In")');
    await expect(page).toHaveURL(/.*\/dashboard/, { timeout: 20000 });
  });

  test('should let an admin open the admin dashboard and see the users tab', async ({ page }) => {
    test.skip(!adminConfigured, 'Admin credentials not configured');

    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: /admin/i })).toBeVisible();
    await expect(page.locator('text=User Management')).toBeVisible();
  });

  test('should show the audit trail tab (crashed before ticket #25)', async ({ page }) => {
    test.skip(!adminConfigured, 'Admin credentials not configured');

    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Audit Trail' }).click();
    await expect(page.locator('text=Audit Trail Viewer')).toBeVisible();
  });
});
