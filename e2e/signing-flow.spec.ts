import { test, expect } from '@playwright/test';

// --- Test Configuration ---
// You must have a .env file in the root of the project with the following variables:
// VITE_SUPABASE_URL=your_supabase_url
// VITE_SUPABASE_ANON_KEY=your_supabase_anon_key

// You also need a test user account in your Supabase project.
const TEST_USER_EMAIL = 'test@example.com';
const TEST_USER_PASSWORD = 'TestPassword123!';

// And a PDF document to upload for the test.
const DOCUMENT_TO_UPLOAD = './test-document.pdf';

// --- Test Suite ---

test.describe('Document Signing Flow', () => {
  let page;
  let context;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();
    
    // Provision the account: SIGN UP first (the old logic always took the
    // sign-in branch because the Sign In tab trigger is always visible —
    // and the signup form requires a full name since ticket #24's gate).
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');

    await page.getByRole('tab', { name: 'Sign Up' }).click();
    await page.fill('#signup-name', 'Test User');
    await page.fill('#signup-email', TEST_USER_EMAIL);
    await page.fill('#signup-password', TEST_USER_PASSWORD);
    await page.click('button:has-text("Create Account")');

    // Success navigates to /dashboard. A repeat run hits "already
    // registered" — but ANY other failure must fail loudly instead of being
    // mistaken for "account exists" (the old check did exactly that).
    const reachedDashboard = await page
      .waitForURL(/.*\/dashboard/, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);

    if (!reachedDashboard) {
      const errorText = (
        await page
          .locator('[role="alert"], [class*="destructive"]')
          .allTextContents()
          .catch(() => [] as string[])
      ).join(' | ');
      if (!/already|exist/i.test(errorText)) {
        throw new Error(
          `Signup neither reached the dashboard nor reported an existing account. ` +
            `url=${page.url()} errors=${errorText || '(none visible)'}`
        );
      }
      // The account already exists (repeat run) — sign in instead.
      await page.getByRole('tab', { name: 'Sign In' }).click();
      await page.fill('#signin-email', TEST_USER_EMAIL);
      await page.fill('#signin-password', TEST_USER_PASSWORD);
      await page.locator('button[type="submit"]').click();
    }

    await page.waitForURL(/.*\/dashboard/, { timeout: 20000 });
  });

  test.afterAll(async () => {
    await page.close();
    await context.close();
  });

  test('should display dashboard with user information', async () => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    
    // Check for welcome message
    await expect(page.locator('h1')).toContainText('Welcome');
    
    // Check for stats cards
    await expect(page.locator('text=Total Documents')).toBeVisible();
    await expect(page.locator('text=Completed')).toBeVisible();
    // strict mode: 'Pending' matches both the stat card and 'Pending Signatures'
    await expect(page.getByRole('heading', { name: 'Pending', exact: true })).toBeVisible();
  });

  test('should allow a user to upload a document', async () => {
    await page.goto('/upload');
    await page.waitForLoadState('networkidle');
    
    await expect(page.locator('h1')).toContainText('Upload Document');
    
    // Upload a PDF file
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(DOCUMENT_TO_UPLOAD);
    
    // Fill in document details
    // per-file inputs are indexed (title-0, description-0) and the submit
    // label is dynamic ("Upload 1 Document") — target by shape/role
    await page.fill('input[id^="title-"]', 'Test Contract');
    await page.fill('textarea[id^="description-"]', 'This is a test contract for E2E testing');

    // Submit the form
    await page.locator('button[type="submit"]').click();

    // Wait for success message ("...has been uploaded successfully.")
    await expect(page.locator('text=uploaded successfully')).toBeVisible({ timeout: 10000 });
  });

  test('should allow a user to send a document for signature', async () => {
    await page.goto('/send');
    await page.waitForLoadState('networkidle');
    
    await expect(page.getByRole('heading', { name: 'Send Document for Signature' })).toBeVisible();
    
    // Select a document — the page has two comboboxes (document + signer
    // role); the document one comes first
    const documentSelect = page.locator('[role="combobox"]').first();
    await documentSelect.click();
    await page.waitForTimeout(500);
    
    // Click the first document option
    const firstOption = page.locator('[role="option"]').first();
    if (await firstOption.isVisible()) {
      await firstOption.click();
    }
    
    // Fill in request title
    await page.fill('input#title', 'Test Signature Request');
    
    // Fill in recipient details
    const recipientEmail = `signer-${Date.now()}@example.com`;
    // recipient inputs are indexed per recipient id; their placeholders
    // ("john@example.com" / "John Doe") contain neither "email" nor "name"
    await page.fill('input[id^="recipient-email-"]', recipientEmail);
    await page.fill('input[id^="recipient-name-"]', 'Test Signer');
    
    // Add a message
    await page.fill('textarea#message', 'Please sign this test document.');
    
    // Send the document
    await page.click('button:has-text("Send for Signature")');
    
    // Wait for success message
    await expect(page.locator('text=Signature request sent successfully')).toBeVisible({ timeout: 10000 });
  });

  test('should display documents in the dashboard', async () => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    
    // Navigate to documents tab
    await page.getByRole('button', { name: 'My Documents' }).click();
    await page.waitForTimeout(500);
    
    // Check for document cards
    const documentCards = page.locator('[class*="card"]');
    const count = await documentCards.count();
    
    if (count > 0) {
      // Check first document card
      const firstCard = documentCards.first();
      await expect(firstCard).toBeVisible();
    }
  });

  test('should show the dock navigation while logged in', async () => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    // dock items are icon-only; labels live in aria-label (hover tooltip is
    // the only visual text)
    await expect(page.getByRole('button', { name: 'My Documents' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Signature Requests' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Recent Activity' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  });

  test('should allow user to sign out', async () => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    
    // Click sign out button
    await page.click('button:has-text("Sign Out")');
    
    // Wait for navigation to auth page
    await page.waitForURL(/.*\/auth/, { timeout: 10000 });
    
    // Verify we're on the auth page
    // strict mode: 'Sign In' matches description, tab and submit button
    await expect(page.getByRole('tab', { name: 'Sign In' })).toBeVisible();
  });
});

test.describe('Authentication Flow', () => {
  test('should display authentication page', async ({ page }) => {
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');
    
    await expect(page.getByRole('tab', { name: 'Sign In' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Sign Up' })).toBeVisible();
  });

  test('should show validation errors for invalid credentials', async ({ page }) => {
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');
    
    // Sign In is the default tab
    
    // Try to submit without credentials
    await page.click('button[type="submit"]');
    
    // Should show validation errors
    // Wrong credentials: the app surfaces its own error (empty submits are
    // blocked by native required-validation and never reach the app)
    await page.fill('#signin-email', 'nobody@example.com');
    await page.fill('#signin-password', 'WrongPassword1!');
    await page.click('button[type="submit"]');
    await expect(page.locator('[role="alert"]').first()).toBeVisible({ timeout: 15000 });
  });

  test('should toggle between sign in and sign up', async ({ page }) => {
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');
    
    // Click sign up
    await page.click('button:has-text("Sign Up")');
    await page.waitForTimeout(500);
    
    await expect(page.locator('text=Create Account')).toBeVisible();
    
    // Click sign in
    await page.click('button:has-text("Sign In")');
    await page.waitForTimeout(500);
    
    await expect(page.locator('#signin-email')).toBeVisible();
    await expect(page.locator('button[type="submit"]').last()).toBeVisible();
  });
});

test.describe('Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should scroll to sections when Features/Pricing are clicked', async ({ page }) => {
    // Navbar buttons scrollIntoView (they are NOT hash links) — assert the
    // real behaviour: the target section ends up in the viewport.
    await page.click('button:has-text("Features")');
    await expect(page.locator('#features')).toBeInViewport();

    await page.click('button:has-text("Pricing")');
    await expect(page.locator('#pricing')).toBeInViewport();
  });

  test('should display the landing navigation', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Features', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pricing', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Contact', exact: true })).toBeVisible();
  });

});
