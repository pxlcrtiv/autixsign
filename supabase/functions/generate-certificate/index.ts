import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';
import { EnhancedCertificate } from './enhanced-certificate.ts';
import type {
  CertificatePayload,
  CertificateVerificationResult,
  EnhancedCertificateResult,
  EnhancedDocumentCertificateResult,
} from './enhanced-certificate.ts';
import { checkRateLimit, getClientIP, sendRateLimitResponse } from '../_shared/rateLimiter.ts';
import { corsHeaders as baseCorsHeaders, securityHeaders } from "../_shared/cors.ts";
import { resolveUserByToken } from "../_shared/auth.ts";

// Every certificate response carries the CORS pair AND the hardening headers
// its original local block bundled (restored after review caught the loss).
const corsHeaders = { ...baseCorsHeaders, ...securityHeaders };


// Create a Supabase client with the service role key
const supabaseClient = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// Helper function to generate a verification code
function generateVerificationCode(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

// Helper function to calculate expiration date (default: 5 years from now)
function calculateExpirationDate(years = 5): string {
  const now = new Date();
  now.setFullYear(now.getFullYear() + years);
  return now.toISOString();
}

// Result shape for legacy (standard) signature certificates
interface StandardCertificateResult {
  success: boolean;
  certificateId: string;
  certificate: CertificatePayload;
  hash: string;
  version: string;
}

// Result shape for legacy (standard) document certificates
interface StandardDocumentCertificateResult {
  success: boolean;
  certificateId: string;
  certificate: CertificatePayload;
  hash: string;
  totalSigners: number;
  version: string;
}

// Row shape used when reading from the signatures table
interface SignatureRow {
  id: string;
  signer_name: string;
  signer_email: string;
  signed_at: string;
  status: string;
}

// Row shape used when reading from the signature_recipients table
interface RecipientRow {
  email: string;
  status: string;
}

// Row shape used when reading from the certificates table
interface CertificateRow {
  id: string;
  certificate_data: CertificatePayload;
  status: string;
  generated_at: string;
  expires_at: string;
  hash_value: string;
}

// Summary of a stored certificate returned to API callers
interface CertificateSummary {
  certificateId: string;
  certificate: CertificatePayload;
  status: string;
  generatedAt: string;
  expiresAt: string;
  hash: string;
}

interface CertificateListResult {
  success: boolean;
  certificates: CertificateSummary[];
  total: number;
}

interface CertificateResult {
  success: boolean;
  certificate: CertificatePayload;
  status: string;
  generatedAt: string;
  expiresAt: string;
  hash: string;
  type: string;
}

// Standard certificate for a signature - legacy support
async function generateSignatureCertificate(signatureId: string): Promise<StandardCertificateResult> {
  // Get signature data
  const { data: signature, error: signatureError } = await supabaseClient
    .from('signatures')
    .select('*, documents(*), signature_requests(*)')
    .eq('id', signatureId)
    .single();

  if (signatureError || !signature) {
    throw new Error('Signature not found');
  }

  // Get recipient data
  const { data: recipient } = await supabaseClient
    .from('signature_recipients')
    .select('*')
    .eq('email', signature.signer_email)
    .eq('signature_request_id', signature.signature_requests.id)
    .single();

  if (!recipient) {
    throw new Error('Recipient not found');
  }

  // Get verification data
  const { data: verification } = await supabaseClient
    .from('signature_verifications')
    .select('*')
    .eq('signature_id', signatureId)
    .single();

  // Get legal timestamp if available
  const { data: timestamp } = await supabaseClient
    .from('legal_timestamps')
    .select('*')
    .eq('signature_id', signatureId)
    .single();

  // Create certificate data
  const certificateData = {
    type: 'signature_certificate',
    version: '1.0',
    certificateId: crypto.randomUUID(),
    signatureId: signature.id,
    documentId: signature.document_id,
    documentTitle: signature.documents.title,
    documentFileName: signature.documents.file_name,
    signer: {
      name: signature.signer_name,
      email: signature.signer_email,
      ipAddress: recipient.ip_address || 'unknown',
    },
    signatureDetails: {
      signedAt: signature.signed_at,
      status: signature.status,
    },
    requestDetails: {
      requestId: signature.signature_requests.id,
      senderName: signature.signature_requests.sender_name || 'Unknown',
      senderEmail: signature.signature_requests.sender_email || 'Unknown',
      requestedAt: signature.signature_requests.created_at,
    },
    verification: verification ? {
      hash: verification.signature_hash,
      documentHash: verification.document_hash,
      timestamp: verification.timestamp,
    } : null,
    legalTimestamp: timestamp ? {
      timestamp: timestamp.timestamp,
      hash: timestamp.hash_value,
      verificationCode: timestamp.proof ? 
        JSON.parse(timestamp.proof).verificationCode : null,
    } : null,
    generatedAt: new Date().toISOString(),
    expiresAt: calculateExpirationDate(),
    verificationCode: generateVerificationCode(),
    metadata: {
      platform: 'AutoSign',
      environment: Deno.env.get('NODE_ENV') || 'production',
    },
  };

  // Create a cryptographic hash of the certificate data
  const hash = crypto.createHash('sha256')
    .update(JSON.stringify(certificateData))
    .digest('hex');

  // Store certificate in database
  const { data, error } = await supabaseClient
    .from('certificates')
    .insert({
      signature_id: signatureId,
      certificate_data: certificateData,
      hash_value: hash,
      generated_at: certificateData.generatedAt,
      expires_at: certificateData.expiresAt,
      status: 'valid',
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return {
    success: true,
    certificateId: data.id,
    certificate: certificateData,
    hash: data.hash_value,
    version: 'standard'
  };
}

// Enhanced certificate for a signature
async function generateEnhancedSignatureCert(signatureId: string): Promise<EnhancedCertificateResult> {
  const enhancedCert = new EnhancedCertificate();
  return enhancedCert.generateEnhancedSignatureCertificate(signatureId);
}

// Standard certificate for a document (all signatures) - legacy support
async function generateDocumentCertificate(signatureRequestId: string): Promise<StandardDocumentCertificateResult> {
  // The parameter is the SIGNATURE REQUEST id (the completion chain's
  // convention): fetch the request and reach its document forward. The old
  // code looked documents up by this id while ALSO querying signatures by
  // it — one id cannot satisfy both, so it always threw (issue #48).
  const { data: request, error: requestError } = await supabaseClient
    .from('signature_requests')
    .select('*, documents(*)')
    .eq('id', signatureRequestId)
    .single();

  if (requestError || !request || !request.documents) {
    throw new Error('Signature request not found');
  }
  const document = request.documents;

  // Sender display name/email live on profiles (signature_requests has
  // sender_id only — sender_name/sender_email never existed).
  const { data: sender } = await supabaseClient
    .from('profiles')
    .select('full_name, email')
    .eq('user_id', request.sender_id)
    .single();

  // Get all signatures for the request (signatures.document_id holds the
  // request id — schema COMMENT from ticket #33)
  const { data: signatures } = await supabaseClient
    .from('signatures')
    .select('*')
    .eq('document_id', signatureRequestId)
    .eq('status', 'completed');

  if (!signatures || signatures.length === 0) {
    throw new Error('No completed signatures found for this document');
  }

  // Get all recipients for the signature request
  const { data: recipients } = await supabaseClient
    .from('signature_recipients')
    .select('*')
    .eq('signature_request_id', signatureRequestId);

  // Get legal timestamp if available (document-scoped)
  const { data: timestamp } = await supabaseClient
    .from('legal_timestamps')
    .select('*')
    .eq('document_id', document.id)
    .single();

  // Create certificate data
  const certificateData = {
    type: 'document_certificate',
    version: '1.0',
    certificateId: crypto.randomUUID(),
    documentId: document.id,
    documentTitle: document.title,
    documentFileName: document.file_name,
    documentDetails: {
      fileSize: document.file_size,
      fileType: document.file_type,
      uploadedAt: document.created_at,
    },
    signatureRequest: {
      requestId: request.id,
      title: request.title,
      senderName: sender?.full_name || 'Unknown',
      senderEmail: sender?.email || 'Unknown',
      requestedAt: request.created_at,
      completedAt: request.completed_at,
      status: request.status,
    },
    signers: signatures.map((sig: SignatureRow) => ({
      id: sig.id,
      name: sig.signer_name,
      email: sig.signer_email,
      signedAt: sig.signed_at,
      recipientStatus: recipients?.find((r: RecipientRow) => r.email === sig.signer_email)?.status,
    })),
    legalTimestamp: timestamp ? {
      timestamp: timestamp.timestamp,
      hash: timestamp.hash_value,
      verificationCode: timestamp.proof ? 
        JSON.parse(timestamp.proof).verificationCode : null,
    } : null,
    generatedAt: new Date().toISOString(),
    expiresAt: calculateExpirationDate(),
    verificationCode: generateVerificationCode(),
    metadata: {
      platform: 'AutoSign',
      environment: Deno.env.get('NODE_ENV') || 'production',
      totalSigners: signatures.length,
      completedSignatures: signatures.filter((sig: SignatureRow) => sig.status === 'completed').length,
    },
  };

  // Create a cryptographic hash of the certificate data
  const hash = crypto.createHash('sha256')
    .update(JSON.stringify(certificateData))
    .digest('hex');

  // Store certificate in database
  const { data, error } = await supabaseClient
    .from('certificates')
    .insert({
      document_id: document.id,
      certificate_data: certificateData,
      hash_value: hash,
      generated_at: certificateData.generatedAt,
      expires_at: certificateData.expiresAt,
      status: 'valid',
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return {
    success: true,
    certificateId: data.id,
    certificate: certificateData,
    hash: data.hash_value,
    totalSigners: signatures.length,
    version: 'standard'
  };
}

// Enhanced certificate for a document
async function generateEnhancedDocumentCert(documentId: string): Promise<EnhancedDocumentCertificateResult> {
  const enhancedCert = new EnhancedCertificate();
  return enhancedCert.generateEnhancedDocumentCertificate(documentId);
}

// Standard certificate verification
async function verifyCertificate(certificateId: string): Promise<CertificateVerificationResult> {
  // Get certificate from database
  const { data: certificate, error: certificateError } = await supabaseClient
    .from('certificates')
    .select('*')
    .eq('id', certificateId)
    .single();

  if (certificateError || !certificate) {
    throw new Error('Certificate not found');
  }

  // If this is an enhanced certificate, use enhanced verification
  if (certificate.type === 'enhanced') {
    const enhancedCert = new EnhancedCertificate();
    return enhancedCert.verifyEnhancedCertificate(certificateId);
  }

  // Standard verification for legacy certificates
  // Check if certificate is valid
  if (certificate.status !== 'valid') {
    return {
      success: false,
      isValid: false,
      reason: `Certificate is ${certificate.status}`,
      certificate: certificate.certificate_data,
      verificationLevel: 'basic'
    };
  }

  // Check if certificate is expired
  const now = new Date();
  const expiresAt = new Date(certificate.expires_at);
  if (now > expiresAt) {
    // Update certificate status to expired
    await supabaseClient
      .from('certificates')
      .update({ status: 'expired' })
      .eq('id', certificateId);

    return {
      success: false,
      isValid: false,
      reason: 'Certificate has expired',
      certificate: certificate.certificate_data,
      verificationLevel: 'basic'
    };
  }

  // Verify certificate hash
  const calculatedHash = crypto.createHash('sha256')
    .update(JSON.stringify(certificate.certificate_data))
    .digest('hex');

  const hashMatch = calculatedHash === certificate.hash_value;

  if (!hashMatch) {
    return {
      success: false,
      isValid: false,
      reason: 'Certificate hash verification failed',
      certificate: certificate.certificate_data,
      verificationLevel: 'medium',
      details: {
        expectedHash: certificate.hash_value,
        calculatedHash
      }
    };
  }

  // If it's a signature certificate, verify the signature is still valid
  if (certificate.signature_id) {
    const { data: signature } = await supabaseClient
      .from('signatures')
      .select('status')
      .eq('id', certificate.signature_id)
      .single();

    if (!signature || signature.status !== 'completed') {
      return {
        success: false,
        isValid: false,
        reason: 'Associated signature is not valid',
        certificate: certificate.certificate_data,
        verificationLevel: 'high'
      };
    }
  }

  // If it's a document certificate, verify the document request is still valid
  if (certificate.document_id) {
    const { data: request } = await supabaseClient
      .from('signature_requests')
      .select('status')
      .eq('document_id', certificate.document_id)
      .single();

    if (!request || request.status === 'voided') {
      return {
        success: false,
        isValid: false,
        reason: 'Associated document request is not valid',
        certificate: certificate.certificate_data,
        verificationLevel: 'high'
      };
    }
  }

  return {
    success: true,
    isValid: true,
    certificate: certificate.certificate_data,
    verifiedAt: now.toISOString(),
    verificationLevel: 'high',
    version: 'standard'
  };
}

// Get certificate by ID
async function getCertificate(certificateId: string): Promise<CertificateResult> {
  const { data: certificate, error } = await supabaseClient
    .from('certificates')
    .select('*')
    .eq('id', certificateId)
    .single();

  if (error || !certificate) {
    throw new Error('Certificate not found');
  }

  // Check if certificate is expired
  const now = new Date();
  const expiresAt = new Date(certificate.expires_at);
  if (now > expiresAt && certificate.status === 'valid') {
    // Update certificate status to expired
    await supabaseClient
      .from('certificates')
      .update({ status: 'expired' })
      .eq('id', certificateId);
    certificate.status = 'expired';
  }

  return {
    success: true,
    certificate: certificate.certificate_data,
    status: certificate.status,
    generatedAt: certificate.generated_at,
    expiresAt: certificate.expires_at,
    hash: certificate.hash_value,
    type: certificate.type || 'standard'
  };
}

// Get certificates for a document
async function getDocumentCertificates(documentId: string): Promise<CertificateListResult> {
  const { data: certificates, error } = await supabaseClient
    .from('certificates')
    .select('*')
    .eq('document_id', documentId)
    .order('generated_at', { ascending: false });

  if (error) {
    throw error;
  }

  return {
    success: true,
    certificates: certificates.map((cert: CertificateRow) => ({
      certificateId: cert.id,
      certificate: cert.certificate_data,
      status: cert.status,
      generatedAt: cert.generated_at,
      expiresAt: cert.expires_at,
      hash: cert.hash_value,
    })),
    total: certificates.length,
  };
}

// Get certificates for a signature
async function getSignatureCertificates(signatureId: string): Promise<CertificateListResult> {
  const { data: certificates, error } = await supabaseClient
    .from('certificates')
    .select('*')
    .eq('signature_id', signatureId)
    .order('generated_at', { ascending: false });

  if (error) {
    throw error;
  }

  return {
    success: true,
    certificates: certificates.map((cert: CertificateRow) => ({
      certificateId: cert.id,
      certificate: cert.certificate_data,
      status: cert.status,
      generatedAt: cert.generated_at,
      expiresAt: cert.expires_at,
      hash: cert.hash_value,
    })),
    total: certificates.length,
  };
}

// Verify user access to generate a certificate
// Rate limiting check using Redis
async function checkRateLimitForCertificate(operation: string, authHeader: string | null, req: Request) {
  // Extract user ID or IP for rate limiting
  let identifier = 'anonymous';
  if (authHeader) {
    const authBearer = authHeader.replace('Bearer ', '');
    const user = await resolveUserByToken(authBearer, supabaseClient);
    if (user) {
      identifier = user.id;
    }
  } else {
    // Use IP address as identifier if no auth
    identifier = await getClientIP(req);
  }
  
  // Use shared rate limiter with Redis
  return await checkRateLimit(identifier, 5, 60); // 5 requests per minute
}

async function verifyUserAccessToCertificate(entityId: string, entityType: 'signature' | 'document', authHeader: string | null) {
  if (!authHeader) {
    return false;
  }

  const authBearer = authHeader.replace('Bearer ', '');

  // Service-to-service callers (complete-signature) authenticate with the
  // FUNCTION_SECRET the route already validated — resolveUserByToken can
  // never resolve it as a user JWT, which made every /document call 403.
  if (
    authBearer === Deno.env.get('FUNCTION_SECRET') ||
    authBearer === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  ) {
    return true;
  }

  const user = await resolveUserByToken(authBearer, supabaseClient);

  if (!user) {
    return false;
  }

  try {
    if (entityType === 'signature') {
      // For signature certificates, verify user is the sender or recipient
      const { data: signature, error: sigError } = await supabaseClient
        .from('signatures')
        .select('*, signature_requests(*, documents(*))')
        .eq('id', entityId)
        .single();

      if (sigError || !signature) {
        return false;
      }

      // Has access if user is the sender
      if (signature.signature_requests.sender_id === user.id) {
        return true;
      }

      // Has access if user is the signer
      if (signature.signer_email) {
        const { data: recipient, error: recipError } = await supabaseClient
          .from('signature_recipients')
          .select('id')
          .eq('email', signature.signer_email)
          .eq('signature_request_id', signature.signature_requests.id)
          .eq('user_id', user.id)
          .single();

        if (!recipError && recipient) {
          return true;
        }
      }
    } else if (entityType === 'document') {
      // entityId is the SIGNATURE REQUEST id (the completion chain's
      // convention) — look the request up and reach its document forward
      // (signature_requests.document_id → documents), never documents by id.
      const { data: request, error: reqError } = await supabaseClient
        .from('signature_requests')
        .select('sender_id, documents(id)')
        .eq('id', entityId)
        .single();

      if (reqError || !request) {
        return false;
      }

      // Has access if user is the sender
      if (request.sender_id === user.id) {
        return true;
      }

      // Has access if user is an admin
      const { data: userRole, error: roleError } = await supabaseClient
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .single();

      if (!roleError && userRole) {
        return true;
      }
    }

    return false;
  } catch (error) {
    console.error('Error verifying user access to certificate:', error);
    return false;
  }
}

// Main request handler
async function handler(req: Request): Promise<Response> {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const path = url.pathname.split('/').filter(Boolean);
    const endpoint = path[path.length - 1];

    // Check authentication for certain endpoints
    if (endpoint !== 'verify' && endpoint !== 'get') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(
          JSON.stringify({ error: 'Authorization header is required' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Verify the service role key or function secret
      const authToken = authHeader.replace('Bearer ', '');
      if (authToken !== Deno.env.get('FUNCTION_SECRET')) {
        return new Response(
          JSON.stringify({ error: 'Invalid authentication' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Handle different endpoints
    switch (endpoint) {
      case 'signature': {
        // Implement rate limiting
        const rateLimitResult = await checkRateLimitForCertificate('certificate-generation', authHeader, req);
        if (!rateLimitResult.allowed) {
          return sendRateLimitResponse(rateLimitResult);
        }

        const { signatureId, certificateType = 'standard' } = await req.json();
        if (!signatureId) {
          throw new Error('signatureId is required');
        }

        // Verify user has access to the signature request
        const hasAccess = await verifyUserAccessToCertificate(signatureId, 'signature', authHeader);
        if (!hasAccess) {
          return new Response(
            JSON.stringify({ error: 'Unauthorized access to generate certificate for this signature' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        let result;
        if (certificateType === 'enhanced') {
          result = await generateEnhancedSignatureCert(signatureId);
        } else {
          result = await generateSignatureCertificate(signatureId);
        }
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'enhanced-signature': {
        // Implement rate limiting
        const rateLimitResult = await checkRateLimitForCertificate('certificate-generation', authHeader, req);
        if (!rateLimitResult.allowed) {
          return sendRateLimitResponse(rateLimitResult);
        }

        const { signatureId } = await req.json();
        if (!signatureId) {
          throw new Error('signatureId is required');
        }

        // Verify user has access to the signature request
        const hasAccess = await verifyUserAccessToCertificate(signatureId, 'signature', authHeader);
        if (!hasAccess) {
          return new Response(
            JSON.stringify({ error: 'Unauthorized access to generate certificate for this signature' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const result = await generateEnhancedSignatureCert(signatureId);
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'document': {
        // Implement rate limiting
        const rateLimitResult = await checkRateLimitForCertificate('certificate-generation', authHeader, req);
        if (!rateLimitResult.allowed) {
          return sendRateLimitResponse(rateLimitResult);
        }

        const { documentId, certificateType = 'standard' } = await req.json();
        if (!documentId) {
          throw new Error('documentId is required');
        }

        // Verify user has access to the document request
        const hasAccess = await verifyUserAccessToCertificate(documentId, 'document', authHeader);
        if (!hasAccess) {
          return new Response(
            JSON.stringify({ error: 'Unauthorized access to generate certificate for this document' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        let result;
        if (certificateType === 'enhanced') {
          result = await generateEnhancedDocumentCert(documentId);
        } else {
          result = await generateDocumentCertificate(documentId);
        }
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'enhanced-document': {
        // Implement rate limiting
        const rateLimitResult = await checkRateLimitForCertificate('certificate-generation', authHeader, req);
        if (!rateLimitResult.allowed) {
          return sendRateLimitResponse(rateLimitResult);
        }

        const { documentId } = await req.json();
        if (!documentId) {
          throw new Error('documentId is required');
        }

        // Verify user has access to the document request
        const hasAccess = await verifyUserAccessToCertificate(documentId, 'document', authHeader);
        if (!hasAccess) {
          return new Response(
            JSON.stringify({ error: 'Unauthorized access to generate certificate for this document' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const result = await generateEnhancedDocumentCert(documentId);
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'verify': {
        const { certificateId } = await req.json();
        if (!certificateId) {
          throw new Error('certificateId is required');
        }
        const result = await verifyCertificate(certificateId);
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get': {
        const { certificateId } = await req.json();
        if (!certificateId) {
          throw new Error('certificateId is required');
        }
        const result = await getCertificate(certificateId);
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'document-certificates': {
        const { documentId } = await req.json();
        if (!documentId) {
          throw new Error('documentId is required');
        }
        const result = await getDocumentCertificates(documentId);
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'signature-certificates': {
        const { signatureId } = await req.json();
        if (!signatureId) {
          throw new Error('signatureId is required');
        }
        const result = await getSignatureCertificates(signatureId);
        return new Response(
          JSON.stringify(result),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'health': {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'Certificate service is healthy',
            version: '1.1',
            features: {
              standardCertificates: true,
              enhancedCertificates: true,
              certificateVerification: true,
              verificationLevels: ['basic', 'medium', 'high'],
              supportedCertificateTypes: ['signature_certificate', 'document_certificate']
            },
            timestamp: new Date().toISOString()
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      default:
        return new Response(
          JSON.stringify({ error: 'Endpoint not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
  } catch (error) {
    console.error('Error in generate-certificate:', error);
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? error.message
        : undefined;
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}

serve(handler);