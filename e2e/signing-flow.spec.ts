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
    
    // Log in before running the tests
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');
    
    // Check if we need to sign in or sign up
    const signInButton = page.locator('button:has-text("Sign In")');
    const signUpButton = page.locator('button:has-text("Sign Up")');
    
    if (await signInButton.isVisible()) {
      await signInButton.click();
      await page.waitForLoadState('networkidle');
      await page.fill('input[type="email"]', TEST_USER_EMAIL);
      await page.fill('input[type="password"]', TEST_USER_PASSWORD);
      await page.click('button[type="submit"]');
    } else if (await signUpButton.isVisible()) {
      await signUpButton.click();
      await page.waitForLoadState('networkidle');
      await page.fill('input[type="email"]', TEST_USER_EMAIL);
      await page.fill('input[type="password"]', TEST_USER_PASSWORD);
      await page.click('button[type="submit"]');
    }
    
    // Wait for navigation to dashboard
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });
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
    await expect(page.locator('text=Pending')).toBeVisible();
  });

  test('should allow a user to upload a document', async () => {
    await page.goto('/upload');
    await page.waitForLoadState('networkidle');
    
    await expect(page.locator('h1')).toContainText('Upload Document');
    
    // Upload a PDF file
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(DOCUMENT_TO_UPLOAD);
    
    // Fill in document details
    await page.fill('input#title', 'Test Contract');
    await page.fill('textarea#description', 'This is a test contract for E2E testing');
    
    // Submit the form
    await page.click('button:has-text("Upload Document")');
    
    // Wait for success message
    await expect(page.locator('text=Document uploaded successfully')).toBeVisible({ timeout: 10000 });
  });

  test('should allow a user to send a document for signature', async () => {
    await page.goto('/send');
    await page.waitForLoadState('networkidle');
    
    await expect(page.locator('h1')).toContainText('Send Document for Signature');
    
    // Select a document
    const documentSelect = page.locator('[role="combobox"]');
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
    await page.fill('input[placeholder*="email"]', recipientEmail);
    await page.fill('input[placeholder*="name"]', 'Test Signer');
    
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
    await page.click('text=My Documents');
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

  test('should allow user to sign out', async () => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    
    // Click sign out button
    await page.click('button:has-text("Sign Out")');
    
    // Wait for navigation to auth page
    await page.waitForURL(/.*\/auth/, { timeout: 10000 });
    
    // Verify we're on the auth page
    await expect(page.locator('text=Sign In')).toBeVisible();
  });
});

test.describe('Authentication Flow', () => {
  test('should display authentication page', async ({ page }) => {
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');
    
    await expect(page.locator('text=Sign In')).toBeVisible();
    await expect(page.locator('text=Sign Up')).toBeVisible();
  });

  test('should show validation errors for invalid credentials', async ({ page }) => {
    await page.goto('/auth');
    await page.waitForLoadState('networkidle');
    
    // Click sign in
    await page.click('button:has-text("Sign In")');
    await page.waitForTimeout(500);
    
    // Try to submit without credentials
    await page.click('button[type="submit"]');
    
    // Should show validation errors
    await expect(page.locator('text=required')).toBeVisible();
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
    
    await expect(page.locator('text=Welcome Back')).toBeVisible();
  });
});

test.describe('Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should navigate between pages', async ({ page }) => {
    // Click on Features
    await page.click('text=Features');
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/.*#features/);
    
    // Click on Pricing
    await page.click('text=Pricing');
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/.*#pricing/);
  });

  test('should display navigation links', async ({ page }) => {
    await expect(page.locator('text=Dashboard')).toBeVisible();
    await expect(page.locator('text=Upload')).toBeVisible();
    await expect(page.locator('text=Billing')).toBeVisible();
  });
});
