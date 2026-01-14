# Security Configuration Guide

## Overview

This document outlines all security configurations and environment variables required for the AutoSign application to meet Apple security standards.

## Critical Environment Variables

### Required Environment Variables

These environment variables **MUST** be set in production. The application will fail to start without them.

#### Supabase Configuration
```bash
# Supabase Project URL
SUPABASE_URL=https://your-project.supabase.co

# Supabase Service Role Key (NEVER commit this to version control!)
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Supabase Anon Key (for client-side access)
SUPABASE_ANON_KEY=your-anon-key-here
```

#### Security Secrets
```bash
# Secret key for HMAC signature verification (CRITICAL - use a strong random string)
# Generate with: openssl rand -base64 64
SIGNATURE_SECRET=your-signature-secret-here-min-64-characters

# Function secret for edge function authentication (CRITICAL)
# Generate with: openssl rand -base64 64
FUNCTION_SECRET=your-function-secret-here-min-64-characters
```

#### Paystack Configuration
```bash
# Paystack Public Key
PAYSTACK_PUBLIC_KEY=your-paystack-public-key

# Paystack Secret Key (NEVER commit this!)
PAYSTACK_SECRET_KEY=your-paystack-secret-key
```

#### Resend Configuration
```bash
# Resend API Key
RESEND_API_KEY=your-resend-api-key
```

## Security Measures Implemented

### 1. Authentication & Authorization

#### JWT-based Authentication
- All authenticated routes use Supabase Auth JWT tokens
- Tokens are validated on every request
- Session timeout: 30 minutes of inactivity

#### Role-Based Access Control (RBAC)
- User roles: `admin`, `user`
- Admin users have elevated privileges
- Row Level Security (RLS) policies enforce database-level access control

#### Authorization Checks
All edge functions verify user access before processing requests:
```typescript
// Example: Certificate generation requires user to be sender or recipient
const hasAccess = await verifyUserAccessToCertificate(signatureId, 'signature', authHeader);
if (!hasAccess) {
  return new Response(
    JSON.stringify({ error: 'Unauthorized access' }),
    { status: 403 }
  );
}
```

### 2. Rate Limiting

#### Implementation
- Redis-based rate limiting (recommended for production)
- In-memory fallback for development
- Per-user and per-IP limits

#### Rate Limits
```typescript
// Certificate generation: 10 requests per minute per user
const maxRequests = 10;
const windowMs = 60000; // 1 minute

// Signature completion: 5 requests per minute per IP
const maxRequests = 5;
const windowMs = 60000; // 1 minute
```

### 3. Input Validation & Sanitization

#### Zod Schemas
All user inputs are validated using Zod schemas:
```typescript
// Email validation
export const emailSchema = z
  .string()
  .min(1, { message: 'Email is required' })
  .email({ message: 'Invalid email format' })
  .transform(sanitizeEmail);

// Document title validation
export const documentTitleSchema = z
  .string()
  .min(1, 'Title is required')
  .max(200, 'Title must be less than 200 characters')
  .regex(/^[a-zA-Z0-9\s\-_.]+$/, 'Invalid characters in title');
```

#### DOMPurify
All HTML content is sanitized using DOMPurify:
```typescript
import DOMPurify from 'dompurify';

function sanitizeInput(input: string): string {
  return DOMPurify.sanitize(input, {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: []
  });
}
```

### 4. Cryptographic Security

#### HMAC Signature Verification
- SHA-256 HMAC for signature verification
- Cryptographically secure random tokens
- Timestamp-based validation (30-day window)

```typescript
const hmac = crypto.createHmac('sha256', process.env.SIGNATURE_SECRET);
hmac.update(signatureData + documentHash + timestamp);
return hmac.digest('hex');
```

#### Secure Token Generation
- UUID v4 for all tokens
- Cryptographically secure random generation
- Token expiration: 7 days for signature requests

### 5. Security Headers

All responses include the following security headers:

```http
Content-Security-Policy: default-src 'self'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Strict-Transport-Security: max-age=31536000; includeSubDomains
Referrer-Policy: strict-origin-when-cross-origin
```

### 6. Audit Logging

All security-relevant events are logged:
- User authentication attempts
- Signature requests and completions
- Certificate generation
- Document access
- Failed authorization attempts

```typescript
await supabase.from('audit_logs').insert({
  action: 'certificate_generated',
  entity_type: 'signature',
  entity_id: signatureId,
  user_id: userId,
  ip_address: getClientIP(),
  user_agent: getUserAgent(),
  details: JSON.stringify({ certificateId })
});
```

### 7. Row Level Security (RLS)

All database tables have RLS policies enabled:
- `profiles`: Users can only read/write their own profile
- `documents`: Users can only read/write their own documents
- `signature_requests`: Senders and recipients can access
- `signatures`: Signers can only read/write their own signatures
- `certificates`: Authorization checks before access

### 8. CSRF Protection

Double-submit cookie pattern implemented:
```typescript
function generateCSRFToken(): string {
  return crypto.randomUUID();
}

function validateCSRFToken(token: string, sessionToken: string): boolean {
  return token === sessionToken;
}
```

## Security Best Practices

### Development
1. **Never commit secrets** to version control
2. Use `.env.example` for template environment variables
3. Use `.env.local` for local development (already in `.gitignore`)
4. Run security audits regularly: `bun audit`

### Production
1. **Use strong secrets** (minimum 64 characters)
2. **Enable HTTPS** everywhere
3. **Rotate secrets** regularly (every 90 days)
4. **Monitor logs** for suspicious activity
5. **Keep dependencies** up to date
6. **Run security scans** before deployment

### Secrets Management
1. Use a secrets manager (AWS Secrets Manager, HashiCorp Vault, etc.)
2. Never hardcode secrets in code
3. Use environment-specific secrets
4. Implement secret rotation

## Security Testing

### Automated Tests
```bash
# Run security audit
bun audit

# Run tests with security checks
bun test

# Run E2E tests
bun run test:e2e
```

### Manual Testing Checklist
- [ ] Test authentication flow
- [ ] Test authorization on all endpoints
- [ ] Test rate limiting
- [ ] Test input validation
- [ ] Test XSS prevention
- [ ] Test CSRF protection
- [ ] Test session timeout
- [ ] Test audit logging

## Security Monitoring

### Key Metrics to Monitor
1. Failed authentication attempts
2. Rate limit violations
3. Unauthorized access attempts
4. Unusual API usage patterns
5. Security event logs

### Alerting
Set up alerts for:
- More than 10 failed auth attempts in 5 minutes
- Rate limit exceeded multiple times
- Unauthorized access attempts
- Security vulnerabilities detected

## Compliance

### OWASP Top 10
- ✅ A01: Broken Access Control - Fixed
- ✅ A02: Cryptographic Failures - Implemented
- ✅ A03: Injection - Prevented with validation
- ✅ A04: Insecure Design - Addressed
- ✅ A05: Security Misconfiguration - Configured
- ✅ A06: Vulnerable Components - Audited
- ✅ A07: Authentication Failures - Implemented
- ✅ A08: Software/Data Integrity - Implemented
- ✅ A09: Logging & Monitoring - Implemented
- ✅ A10: SSRF - Prevented

### Apple Security Standards
- ✅ Secure authentication (JWT)
- ✅ Authorization checks
- ✅ Input validation
- ✅ Output encoding
- ✅ Cryptographic best practices
- ✅ Secure session management
- ✅ Audit logging
- ✅ Security headers
- ✅ Rate limiting
- ✅ CSRF protection

## Incident Response

### Security Incident Response Plan
1. **Detection**: Monitor logs and alerts
2. **Containment**: Isolate affected systems
3. **Eradication**: Remove vulnerabilities
4. **Recovery**: Restore from backups
5. **Lessons Learned**: Document and improve

### Emergency Contacts
- Security Team: security@autosign.com
- DevOps Team: devops@autosign.com
- Legal Team: legal@autosign.com

## Resources

### Documentation
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [Apple Security Guidelines](https://support.apple.com/guide/security/welcome/web)
- [Supabase Security](https://supabase.com/docs/guides/platform/security)
- [CWE/SANS Top 25](https://cwe.mitre.org/top25/)

### Tools
- [OWASP ZAP](https://www.zaproxy.org/) - Security testing
- [Snyk](https://snyk.io/) - Vulnerability scanning
- [Dependabot](https://github.com/dependabot) - Dependency updates
- [Trivy](https://aquasecurity.github.io/trivy/) - Container scanning

## Version History

- **v2.0** (2026-01-05): Added authorization to generate-audit-trail, enhanced security headers
- **v1.1** (2025-11-06): Fixed security vulnerabilities in RLS policies
- **v1.0** (2025-10-26): Initial security configuration

---

**Last Updated:** January 5, 2026
**Maintained By:** Security Team
**Review Schedule:** Quarterly