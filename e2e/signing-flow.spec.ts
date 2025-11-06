import { test, expect } from '@playwright/test';

// --- Test Configuration ---
// You must have a .env file in the root of the project with the following variables:
// VITE_SUPABASE_URL=your_supabase_url
// VITE_SUPABASE_ANON_KEY=your_supabase_anon_key

// You also need a test user account in your Supabase project.
const TEST_USER_EMAIL = 'test@example.com';
const TEST_USER_PASSWORD = 'password123';

// And a PDF document to upload for the test.
const DOCUMENT_TO_UPLOAD = './test-document.pdf';

// --- Test Suite ---

test.describe('Successful Document Signing Flow', () => {
  let page;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    // Log in before running the tests
    await page.goto('/login');
    await page.fill('input[name="email"]', TEST_USER_EMAIL);
    await page.fill('input[name="password"]', TEST_USER_PASSWORD);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL('/dashboard');
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('should allow a user to upload, send, and sign a document', async () => {
    // 1. Go to Upload Page and upload a document
    await page.goto('/upload');
    await expect(page.locator('h1')).toContainText('Upload Your Document');
    
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.click('button:has-text("Upload PDF")');
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(DOCUMENT_TO_UPLOAD);

    await expect(page.locator('h2')).toContainText('Upload Successful');
    await page.click('a:has-text("Prepare for Signing")');

    // 2. Go to Send Page and configure the signature request
    await expect(page).toHaveURL(/.*\/send/);
    await expect(page.locator('h1')).toContainText('Prepare Document for Signing');

    // Fill in recipient details
    const recipientEmail = `signer-${Date.now()}@example.com`;
    await page.fill('input[name="recipients.0.email"]', recipientEmail);
    await page.fill('input[name="recipients.0.name"]', 'Test Signer');

    // Add a signature field (this assumes a PDF viewer is rendered)
    // Note: This part is highly dependent on the PDFViewer component implementation.
    // We are assuming a div that represents the document canvas.
    const pdfCanvas = page.locator('.pdf-viewer-canvas'); // Adjust selector as needed
    await pdfCanvas.click({ position: { x: 100, y: 200 } });

    // Send the document
    await page.click('button:has-text("Send for Signature")');
    await expect(page.locator('h2')).toContainText('Signature Request Sent');

    // 3. Get the signing link via the new test function
    const tokenResponse = await page.request.post(`/functions/v1/get-latest-signing-token`, {
      data: { email: recipientEmail },
    });
    const { token } = await tokenResponse.json();
    expect(token).toBeDefined();

    const signingLink = `/sign/${token}`;

    // 4. Open signing page in a new context to simulate a different user
    const signerContext = await browser.newContext();
    const signerPage = await signerContext.newPage();
    await signerPage.goto(signingLink);

    await expect(signerPage.locator('h1')).toContainText('You have been requested to sign');
    await signerPage.click('button:has-text("Review & Sign")');
    
    // This assumes a signature pad component is rendered.
    // A more robust test might check for the canvas element.
    await signerPage.click('.signature-pad-class'); // Adjust selector as needed
    await signerPage.click('button:has-text("Adopt and Sign")');
    
    await expect(signerPage.locator('h2')).toContainText('Document Signed Successfully');
    await signerPage.close();

    // 5. Verify document status on the sender's dashboard
    await page.goto('/dashboard');
    const signedDocument = page.locator('.document-list-item').first();
    await expect(signedDocument).toContainText('Completed');
  });
});
