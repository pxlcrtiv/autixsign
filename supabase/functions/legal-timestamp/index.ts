import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';
import { checkRateLimit, sendRateLimitResponse, getClientIP, validateRequestSize } from "../_shared/rateLimiter.ts";

// Initialize Supabase client
const supabaseClient = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
);

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

// Security headers
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

// Main handler
const handler = async (req: Request) => {
  // Handle OPTIONS requests for CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Validate request size (max 1MB)
    const sizeValidation = await validateRequestSize(req, 1 * 1024 * 1024);
    if (!sizeValidation.valid) {
      return new Response(
        JSON.stringify({ error: 'Request too large' }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Authenticate using FUNCTION_SECRET
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '');
    const functionSecret = Deno.env.get('FUNCTION_SECRET');

    if (!functionSecret || token !== functionSecret) {
      return new Response(
        JSON.stringify({ error: 'Invalid authentication' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get client IP for rate limiting
    const clientIp = await getClientIP(req);

    // Check rate limiting (50 requests per minute per IP)
    const rateLimitResult = await checkRateLimit(clientIp, 50, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const { pathname } = new URL(req.url);

    // Generate legal timestamp for a document or signature
    if (pathname === '/generate') {
      const body = await req.json();
      const { documentId, signatureId } = body;

      if (!documentId && !signatureId) {
        return new Response(
          JSON.stringify({ error: 'Either documentId or signatureId is required' }),
          { status: 400, headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Generate timestamp and cryptographic proof
      const timestampResult = await generateLegalTimestamp(documentId, signatureId);

      return new Response(
        JSON.stringify(timestampResult),
        { headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify legal timestamp
    if (pathname === '/verify') {
      const body = await req.json();
      const { timestampId } = body;

      if (!timestampId) {
        return new Response(
          JSON.stringify({ error: 'timestampId is required' }),
          { status: 400, headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Verify timestamp
      const verificationResult = await verifyLegalTimestamp(timestampId);

      return new Response(
        JSON.stringify(verificationResult),
        { headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get timestamps for a document
    if (pathname === '/document-timestamps') {
      const body = await req.json();
      const { documentId } = body;

      if (!documentId) {
        return new Response(
          JSON.stringify({ error: 'documentId is required' }),
          { status: 400, headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Get timestamps
      const timestamps = await getTimestampsForDocument(documentId);

      return new Response(
        JSON.stringify(timestamps),
        { headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Health check endpoint
    if (pathname === '/health') {
      return new Response(
        JSON.stringify({ status: 'ok' }),
        { headers: { ...corsHeaders, ...securityHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Not found' }),
      { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in legal-timestamp function:', error);
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? error.message
        : undefined;
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

// Generate a legal timestamp with cryptographic proof
async function generateLegalTimestamp(documentId?: string, signatureId?: string) {
  const now = new Date();
  const timestamp = now.toISOString();
  
  // Get relevant data for hash generation
  let referenceData = '';
  let type = '';
  
  if (documentId) {
    const { data: document } = await supabaseClient
      .from('documents')
      .select('file_path, original_document_url')
      .eq('id', documentId)
      .single();
    
    if (document) {
      referenceData = `${documentId}:${document.file_path}:${document.original_document_url}`;
      type = 'document';
    }
  } else if (signatureId) {
    const { data: signature } = await supabaseClient
      .from('signatures')
      .select('signature_data, document_id, signer_email')
      .eq('id', signatureId)
      .single();
    
    if (signature) {
      referenceData = `${signatureId}:${signature.signature_data}:${signature.document_id}:${signature.signer_email}`;
      type = 'signature';
    }
  }
  
  // Create a cryptographic hash of the data + timestamp
  const combinedData = `${referenceData}:${timestamp}`;
  const hash = crypto.createHash('sha256').update(combinedData).digest('hex');
  
  // Generate a proof of timestamp (simplified version)
  // In a production environment, you would integrate with a trusted timestamp authority
  const proof = {
    hash,
    timestamp,
    verificationCode: generateVerificationCode(),
    // In production, this would include TSP response or blockchain proof
    metadata: {
      algorithm: 'SHA-256',
      version: '1.0',
      generatedBy: 'AutoSign Legal Timestamp Service'
    }
  };
  
  // Store timestamp in database
  const { data, error } = await supabaseClient
    .from('legal_timestamps')
    .insert({
      document_id: documentId,
      signature_id: signatureId,
      timestamp,
      hash_value: hash,
      proof: JSON.stringify(proof),
      type,
      status: 'valid'
    })
    .select()
    .single();
  
  if (error) {
    throw error;
  }
  
  return {
    success: true,
    timestampId: data.id,
    timestamp: data.timestamp,
    hash: data.hash_value,
    proof,
    type: data.type
  };
}

// Verify a legal timestamp
async function verifyLegalTimestamp(timestampId: string) {
  const { data: timestamp, error } = await supabaseClient
    .from('legal_timestamps')
    .select('*, documents(file_path), signatures(signature_data)')
    .eq('id', timestampId)
    .single();
  
  if (error || !timestamp) {
    throw new Error('Timestamp not found');
  }
  
  try {
    const proof = JSON.parse(timestamp.proof);
    
    // Reconstruct the original data for verification
    let referenceData = '';
    
    if (timestamp.document_id && timestamp.documents) {
      referenceData = `${timestamp.document_id}:${timestamp.documents.file_path}:${timestamp.documents.original_document_url}`;
    } else if (timestamp.signature_id && timestamp.signatures) {
      referenceData = `${timestamp.signature_id}:${timestamp.signatures.signature_data}:${timestamp.signatures.document_id}:${timestamp.signatures.signer_email}`;
    }
    
    // Recompute hash
    const combinedData = `${referenceData}:${timestamp.timestamp}`;
    const computedHash = crypto.createHash('sha256').update(combinedData).digest('hex');
    
    // Verify hash matches
    const isHashValid = computedHash === timestamp.hash_value;
    
    // Verify timestamp is within a reasonable timeframe (not from the future)
    const timestampDate = new Date(timestamp.timestamp);
    const now = new Date();
    const isTimestampValid = timestampDate.getTime() <= now.getTime();
    
    // Update status if verification fails
    if (!isHashValid || !isTimestampValid) {
      await supabaseClient
        .from('legal_timestamps')
        .update({ status: 'invalid' })
        .eq('id', timestampId);
    }
    
    return {
      success: true,
      isValid: isHashValid && isTimestampValid,
      timestamp: timestamp.timestamp,
      type: timestamp.type,
      documentId: timestamp.document_id,
      signatureId: timestamp.signature_id,
      verificationDetails: {
        hashMatch: isHashValid,
        timestampReasonable: isTimestampValid,
        timestampAge: calculateTimestampAge(timestamp.timestamp)
      }
    };
  } catch (verifyError) {
    throw new Error(`Verification failed: ${verifyError.message}`);
  }
}

// Get all timestamps for a document
async function getTimestampsForDocument(documentId: string) {
  const { data: timestamps, error } = await supabaseClient
    .from('legal_timestamps')
    .select('id, timestamp, type, status, hash_value')
    .eq('document_id', documentId)
    .order('timestamp', { ascending: false });
  
  if (error) {
    throw error;
  }
  
  return {
    success: true,
    documentId,
    timestamps: timestamps || []
  };
}

// Helper functions
function generateVerificationCode(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

function calculateTimestampAge(timestamp: string): string {
  const timestampDate = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - timestampDate.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) {
    return 'Today';
  } else if (diffDays === 1) {
    return '1 day ago';
  } else if (diffDays < 30) {
    return `${diffDays} days ago`;
  } else if (diffDays < 365) {
    const months = Math.floor(diffDays / 30);
    return `${months} ${months === 1 ? 'month' : 'months'} ago`;
  } else {
    const years = Math.floor(diffDays / 365);
    return `${years} ${years === 1 ? 'year' : 'years'} ago`;
  }
}

serve(handler);