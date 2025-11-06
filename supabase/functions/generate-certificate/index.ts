import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';
import { EnhancedCertificate } from './enhanced-certificate.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

// Standard certificate for a signature - legacy support
async function generateSignatureCertificate(signatureId: string): Promise<any> {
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
      type: 'standard'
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
async function generateEnhancedSignatureCert(signatureId: string): Promise<any> {
  const enhancedCert = new EnhancedCertificate();
  return enhancedCert.generateEnhancedSignatureCertificate(signatureId);
}

// Standard certificate for a document (all signatures) - legacy support
async function generateDocumentCertificate(documentId: string): Promise<any> {
  // Get document data
  const { data: document, error: documentError } = await supabaseClient
    .from('documents')
    .select('*, signature_requests(*)')
    .eq('id', documentId)
    .single();

  if (documentError || !document) {
    throw new Error('Document not found');
  }

  if (!document.signature_requests) {
    throw new Error('No signature request associated with this document');
  }

  // Get all signatures for the document
  const { data: signatures } = await supabaseClient
    .from('signatures')
    .select('*')
    .eq('document_id', documentId)
    .eq('status', 'completed');

  if (!signatures || signatures.length === 0) {
    throw new Error('No completed signatures found for this document');
  }

  // Get all recipients for the signature request
  const { data: recipients } = await supabaseClient
    .from('signature_recipients')
    .select('*')
    .eq('signature_request_id', document.signature_requests.id);

  // Get legal timestamp if available
  const { data: timestamp } = await supabaseClient
    .from('legal_timestamps')
    .select('*')
    .eq('document_id', documentId)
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
      requestId: document.signature_requests.id,
      title: document.signature_requests.title,
      senderName: document.signature_requests.sender_name || 'Unknown',
      senderEmail: document.signature_requests.sender_email || 'Unknown',
      requestedAt: document.signature_requests.created_at,
      completedAt: document.signature_requests.completed_at,
      status: document.signature_requests.status,
    },
    signers: signatures.map((sig: any) => ({
      id: sig.id,
      name: sig.signer_name,
      email: sig.signer_email,
      signedAt: sig.signed_at,
      recipientStatus: recipients?.find((r: any) => r.email === sig.signer_email)?.status,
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
      completedSignatures: signatures.filter((sig: any) => sig.status === 'completed').length,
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
      document_id: documentId,
      certificate_data: certificateData,
      hash_value: hash,
      generated_at: certificateData.generatedAt,
      expires_at: certificateData.expiresAt,
      status: 'valid',
      type: 'standard'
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
async function generateEnhancedDocumentCert(documentId: string): Promise<any> {
  const enhancedCert = new EnhancedCertificate();
  return enhancedCert.generateEnhancedDocumentCertificate(documentId);
}

// Standard certificate verification
async function verifyCertificate(certificateId: string): Promise<any> {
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
async function getCertificate(certificateId: string): Promise<any> {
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
async function getDocumentCertificates(documentId: string): Promise<any> {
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
    certificates: certificates.map((cert: any) => ({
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
async function getSignatureCertificates(signatureId: string): Promise<any> {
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
    certificates: certificates.map((cert: any) => ({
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
// Rate limiting check
async function checkRateLimit(operation: string, authHeader: string | null) {
  // In a real implementation, you would use a Redis store or similar
  // For this implementation, we'll use a simple in-memory approach (not suitable for production)
  // Production implementation should use a persistent store like Redis
  
  // Extract user ID or IP for rate limiting
  let identifier = 'anonymous';
  if (authHeader) {
    const authBearer = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabaseClient.auth.getUser(authBearer);
    if (user) {
      identifier = user.id;
    }
  } else {
    // Use IP address as identifier if no auth
    // Note: In real production, you'd need to extract the real IP from headers
    identifier = 'anonymous'; // Placeholder
  }
  
  const key = `${operation}:${identifier}`;
  const now = Date.now();
  
  // Get current rate limit data (simulated with a simple in-memory store)
  const current = rateLimitStore.get(key) || { count: 0, resetTime: now + 60000 }; // 1 minute window
  
  // Check if reset time has passed
  if (now > current.resetTime) {
    current.count = 0;
    current.resetTime = now + 60000; // Reset to 1 minute from now
  }
  
  // Increment count
  current.count++;
  
  // Store updated rate limit data
  rateLimitStore.set(key, current);
  
  // Define limits (10 requests per minute per user/IP)
  const maxRequests = 10;
  
  return {
    allowed: current.count <= maxRequests,
    count: current.count,
    remaining: Math.max(0, maxRequests - current.count),
    resetTime: current.resetTime
  };
}

// In-memory rate limit store (should be replaced with Redis in production)
const rateLimitStore = new Map();

async function verifyUserAccessToCertificate(entityId: string, entityType: 'signature' | 'document', authHeader: string | null) {
  if (!authHeader) {
    return false;
  }

  // Get the authenticated user
  const authBearer = authHeader.replace('Bearer ', '');
  const { data: { user }, error: userError } = await supabaseClient.auth.getUser(authBearer);

  if (userError || !user) {
    return false;
  }

  try {
    if (entityType === 'signature') {
      // For signature certificates, verify user is the sender or recipient
      const { data: signature, error: sigError } = await supabaseClient
        .from('signatures')
        .select('*, documents(*), signature_requests(*)')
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
      // For document certificates, verify user is the sender of the associated request
      const { data: document, error: docError } = await supabaseClient
        .from('documents')
        .select('*, signature_requests(*)')
        .eq('id', entityId)
        .single();

      if (docError || !document || !document.signature_requests) {
        return false;
      }

      // Has access if user is the sender
      if (document.signature_requests.sender_id === user.id) {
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
        const rateLimitResult = await checkRateLimit('certificate-generation', authHeader);
        if (!rateLimitResult.allowed) {
          return new Response(
            JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }),
            { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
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
        const rateLimitResult = await checkRateLimit('certificate-generation', authHeader);
        if (!rateLimitResult.allowed) {
          return new Response(
            JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }),
            { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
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
        const rateLimitResult = await checkRateLimit('certificate-generation', authHeader);
        if (!rateLimitResult.allowed) {
          return new Response(
            JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }),
            { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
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
  } catch (error: any) {
    console.error('Error in generate-certificate:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}

serve(handler);