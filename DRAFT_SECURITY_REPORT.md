### Token Generation and Distribution

**Vulnerability:** None
**Severity:** Low (Informational)
**Location:** `supabase/functions/send-signature-request/index.ts`
**Description:** The `token` used to identify signature recipients is generated using `crypto.randomUUID()`, which provides a strong, unguessable identifier. The token is securely stored in the database and distributed to recipients via email within a unique signing URL. This approach effectively mitigates Insecure Direct Object Reference (IDOR) vulnerabilities related to the token itself.
**Recommendation:** No immediate action required. Continue to ensure that email communication channels are secure to prevent token interception.

### Broken Access Control in `signature_fields` RLS Policy

**Vulnerability:** Broken Access Control (IDOR/Privilege Escalation)
**Severity:** Critical
**Location:** `supabase/migrations/20251005005638_cfce7281-bffb-4c49-ad97-f8a6a6b6ad05.sql` (Line 164)
**Line Content:** `ON public.signature_fields FOR UPDATE USING (true);`
**Description:** The Row Level Security (RLS) policy for `public.signature_fields` allows any recipient (`Recipients can update field values`) to update any field's `value` in the `signature_fields` table, as indicated by `USING (true)`. This means that a recipient of *any* signature request can modify the content of *any* signature field belonging to *any* other signature request. This is a severe broken access control vulnerability that could lead to unauthorized modification of signed documents.
**Recommendation:** Modify the RLS policy for `public.signature_fields` to ensure that a recipient can only update the `value` of fields that are associated with their specific `recipient_id` and `signature_request_id`. The policy should verify that `recipient_id = auth.uid()` (or similar logic to ensure the authenticated user is the intended recipient for that specific field) and that the `signature_request_id` matches an active request they are part of.

### `signatureData` Usage in Backend Functions

**Vulnerability:** None (in backend functions)
**Severity:** Low (Informational)
**Description:** In the `complete-signature`, `validate-signature`, and `legal-timestamp` Supabase functions, `signatureData` is used for storage and cryptographic hashing. It is not directly rendered into HTML or executed as code within these backend processes. Therefore, no direct XSS vulnerability is introduced by the backend's handling of `signatureData`.
**Recommendation:** While backend usage is secure, a thorough review of frontend rendering of `signatureData` is still required to ensure no XSS vulnerabilities exist if `signatureData` contains executable content (e.g., SVG with scripts).

### `signature_fields.value` Usage in `process-pdf` Function and Frontend

**Vulnerability:** None (direct XSS in current usage)
**Severity:** Low (Informational, but critical due to RLS)
**Description:** The `process-pdf` Supabase function does not read or utilize the `value` column from the `signature_fields` table. Searches across the frontend (`src/`) also did not reveal any direct rendering or display of `signature_fields.value`. This suggests that `signature_fields.value` is either not currently used for display, or its usage is indirect and not immediately apparent. However, the critical RLS vulnerability on `signature_fields` means that unauthorized parties can modify this value, which could lead to data integrity issues if it is used in an unforeseen way.
**Recommendation:** The RLS policy for `public.signature_fields` must be corrected immediately to prevent unauthorized updates. Furthermore, the intended purpose and usage of `signature_fields.value` should be clarified. If it is not used, it should be removed from the schema. If it is used, its usage must be thoroughly audited for potential vulnerabilities.

### Lack of Rate Limiting in `complete-signature` Function

**Vulnerability:** Denial of Service / Resource Exhaustion
**Severity:** Medium
**Location:** `supabase/functions/complete-signature/index.ts`
**Description:** The `complete-signature` function, exposed via HTTP, does not implement any explicit rate limiting. While the `token` is a strong UUID, an attacker could potentially flood the endpoint with requests. This could lead to increased resource consumption (database calls, function invocations) and potentially denial of service for legitimate users, or increased costs for the application owner.
**Recommendation:** Implement rate limiting for the `complete-signature` endpoint. This can be done at the API Gateway level (if available in Supabase or a proxy) or within the function itself using a mechanism like a Redis store to track request counts per IP address or token.

### Broken Access Control in `generate-audit-trail` Function

**Vulnerability:** Broken Access Control (Information Leakage)
**Severity:** High
**Location:** `supabase/functions/generate-audit-trail/index.ts`
**Description:** The `generate-audit-trail` function allows any caller to generate an audit trail for any `signatureRequestId` by providing a valid ID in the request body. There is no authorization check to verify if the caller is authorized to view the audit trail for the specified signature request. This could lead to unauthorized information leakage, as audit trails contain sensitive details such as recipient emails, IP addresses, and actions taken.
**Recommendation:** Implement an authorization check within the `generate-audit-trail` function to ensure that only authorized users (e.g., the sender of the signature request or an administrator) can generate audit trails for a given `signatureRequestId`. This can be done by verifying the `Authorization` header and checking the user's ID against the `sender_id` of the `signature_requests` table or by checking for an 'admin' role.

### Broken Access Control in `enhanced-certificate` Function

**Vulnerability:** Broken Access Control (IDOR/Forgery)
**Severity:** Critical
**Location:** `supabase/functions/generate-certificate/enhanced-certificate.ts`
**Description:** The `generateEnhancedSignatureCertificate` and `generateEnhancedDocumentCertificate` methods within the `EnhancedCertificate` class do not perform any authorization checks. These methods use a Supabase client with service role key privileges. This means that any caller who can invoke these functions (e.g., if exposed via an authenticated endpoint without further checks) can generate enhanced certificates for any `signatureId` or `documentId`. This could lead to unauthorized generation of official-looking certificates, potentially enabling forgery or information leakage.
**Recommendation:** Implement robust authorization checks within both `generateEnhancedSignatureCertificate` and `generateEnhancedDocumentCertificate` methods. These checks should verify that the caller is authorized to generate a certificate for the specified signature or document (e.g., the sender of the signature request, a recipient of the signature request, or an administrator). This can be achieved by checking the `Authorization` header and verifying the user's ID against relevant database records.

### Runtime Error / Data Inconsistency in `enhanced-certificate` Function (`location_data`)

**Vulnerability:** Runtime Error / Data Inconsistency
**Severity:** Medium
**Location:** `supabase/functions/generate-certificate/enhanced-certificate.ts` (Line 251)
**Line Content:** `location: recipient.location_data ? JSON.parse(recipient.location_data) : null`
**Description:** The `enhanced-certificate` function attempts to read `recipient.location_data` and parse it as JSON. However, the `signature_recipients` table schema (as defined in `supabase/migrations/20251005005638_cfce7281-bffb-4c49-ad97-f8a6a6b6ad05.sql`) does not include a `location_data` column. This will result in `recipient.location_data` being `undefined`, leading to a runtime error when `JSON.parse(undefined)` is executed. This indicates a data model inconsistency or an incomplete feature implementation.
**Recommendation:**
1.  **Correct Data Model:** If `location_data` is intended to be stored, add a `location_data JSONB` column to the `signature_recipients` table via a new database migration.
2.  **Populate Data:** Implement logic to capture and store `location_data` (e.g., IP geolocation) when a recipient signs a document.
3.  **Graceful Handling:** In `enhanced-certificate.ts`, add a check for `recipient.location_data` being `undefined` or `null` before attempting `JSON.parse`. Additionally, wrap `JSON.parse` in a `try-catch` block to handle potential malformed JSON gracefully.

### Hardcoded Secret in `validate-signature` Function (`SIGNATURE_SECRET`)

**Vulnerability:** Hardcoded Secret
**Severity:** High
**Location:** `supabase/functions/validate-signature/index.ts` (Line 30)
**Line Content:** `const hmac = crypto.createHmac('sha256', process.env.SIGNATURE_SECRET || 'default-secret-key');`
**Description:** The `validate-signature` function uses `process.env.SIGNATURE_SECRET` for generating HMAC hashes. If this environment variable is not set, it defaults to `'default-secret-key'`. In a production environment, using a hardcoded default secret key makes the HMAC easily forgeable, compromising the integrity and authenticity of signatures. An attacker could generate valid HMACs with this known secret, leading to forged signatures.
**Recommendation:** Remove the default value `'default-secret-key'`. The application should explicitly fail or refuse to start if `process.env.SIGNATURE_SECRET` is not provided in a production environment. Ensure that `SIGNATURE_SECRET` is a strong, randomly generated key and is securely managed (e.g., via environment variables or a secrets manager).

### Missing Rate Limiting in `generate-certificate` Function

**Vulnerability:** Denial of Service / Resource Exhaustion
**Severity:** Medium
**Location:** `supabase/functions/generate-certificate/index.ts` (Applies to all certificate generation endpoints)
**Description:** The `generate-certificate` function, which exposes endpoints for generating both standard and enhanced certificates, does not implement any explicit rate limiting. Certificate generation is a resource-intensive process involving multiple database calls, cryptographic operations (hashing, Merkle tree creation), and potentially PDF generation and storage uploads. An attacker could flood these endpoints with requests, leading to increased resource consumption, potential denial of service for legitimate users, and higher operational costs.
**Recommendation:** Implement rate limiting for all endpoints exposed by the `generate-certificate` function. This should be done at the API Gateway level if possible to protect the function itself, or within the function using a mechanism like a Redis store to track and limit requests per IP address or authenticated user.

### Broken Access Control in `generate-certificate` Function (Standard Certificates)

**Vulnerability:** Broken Access Control (IDOR/Forgery)
**Severity:** Critical
**Location:** `supabase/functions/generate-certificate/index.ts` (Applies to `generateSignatureCertificate` and `generateDocumentCertificate` functions)
**Description:** The `generateSignatureCertificate` and `generateDocumentCertificate` functions, responsible for generating standard certificates, do not perform any authorization checks. These functions use a Supabase client with service role key privileges. This means that any caller who can invoke these functions (e.g., if exposed via an authenticated endpoint without further checks) can generate standard certificates for any `signatureId` or `documentId`. This could lead to unauthorized generation of official-looking certificates, potentially enabling forgery or information leakage.
**Recommendation:** Implement robust authorization checks within both `generateSignatureCertificate` and `generateDocumentCertificate` functions. These checks should verify that the caller is authorized to generate a certificate for the specified signature or document (e.g., the sender of the signature request, a recipient of the signature request, or an administrator). This can be achieved by checking the `Authorization` header and verifying the user's ID against relevant database records.