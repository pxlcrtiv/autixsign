import { test, expect } from '@playwright/test';

// --- Test Configuration ---
// You must have a .env file in the root of the project with the following variables:
// VITE_SUPABASE_URL=your_supabase_url
// VITE_SUPABASE_ANON_KEY=your_supabase_anon_key

// You also need a test admin user account and a regular user account.
const ADMIN_USER_EMAIL = 'admin@example.com';
const ADMIN_USER_PASSWORD = 'password123';
const TARGET_USER_EMAIL = 'user-to-change@example.com';

// --- Test Suite ---

test.describe('Admin Dashboard Flow', () => {
  let page;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    // Log in as an admin before running the tests
    await page.goto('/login');
    await page.fill('input[name="email"]', ADMIN_USER_EMAIL);
    await page.fill('input[name="password"]', ADMIN_USER_PASSWORD);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL('/dashboard');
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('should allow an admin to change a user\'s role and subscription', async () => {
    // 1. Go to Admin Dashboard
    await page.goto('/admin');
    await expect(page.locator('h1')).toContainText('AutoSign Admin');

    // 2. Find the target user in the list
    const userRow = page.locator('.user-row-class', { hasText: TARGET_USER_EMAIL }); // Adjust selector as needed
    await expect(userRow).toBeVisible();

    // 3. Change the user's role
    await userRow.locator('select[name="role-select"]').selectOption('admin'); // Adjust selector as needed
    await page.click('button:has-text("Confirm")'); // Assumes a confirmation dialog
    await expect(userRow.locator('select[name="role-select"]')).toHaveValue('admin');

    // 4. Change the user's subscription
    await userRow.locator('select[name="sub-select"]').selectOption('premium'); // Adjust selector as needed
    await page.click('button:has-text("Confirm")'); // Assumes a confirmation dialog
    await expect(userRow.locator('select[name="sub-select"]')).toHaveValue('premium');
  });
});
