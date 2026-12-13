import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';
import { checkRateLimit, getClientIP, sendRateLimitResponse } from '../_shared/rateLimiter.ts';
import { corsHeadersWithMethods as corsPreflightHeaders } from "../_shared/cors.ts";

// Initialize environment variables
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SIGNATURE_SECRET = Deno.env.get('SIGNATURE_SECRET')!;
const FUNCTION_SECRET = Deno.env.get('FUNCTION_SECRET')!;

// Initialize Supabase client
const supabaseAdmin = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Generate a cryptographic hash for a signature
 */
const generateSignatureHash = (signatureData: string, documentHash: string, timestamp: string): string => {
  const encoder = new TextEncoder();
  const key = encoder.encode(SIGNATURE_SECRET);
  const data = encoder.encode(signatureData + documentHash + timestamp);
  
  return crypto.subtle
    .digest('SHA-256', key)
    .then(hash => {
      const hashArray = Array.from(new Uint8Array(hash));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    });
};

/**
 * Generate a hash for a document
 */
const generateDocumentHash = async (filePath: string): Promise<string> => {
  // In a real implementation, we would read the file content and generate a hash
  // For now, we'll use a placeholder based on the file path
  const encoder = new TextEncoder();
  const data = encoder.encode(filePath);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Verify a signature
 */
const verifySignature = async (signatureId: string) => {
  try {
    // Get signature data
    const { data: signature, error: signatureError } = await supabaseAdmin
      .from('signatures')
      .select('*, signature_requests!inner(documents(file_path))')
      .eq('id', signatureId)
      .single();

    if (signatureError || !signature) {
      throw new Error('Signature not found');
    }

    // Get recipient data
    const { data: recipient } = await supabaseAdmin
      .from('signature_recipients')
      .select('*')
      .eq('email', signature.signer_email)
      .single();

    if (!recipient) {
      throw new Error('Signer not found');
    }

    // Get verification data
    const { data: verification } = await supabaseAdmin
      .from('signature_verifications')
      .select('*')
      .eq('signature_id', signatureId)
      .single();

    if (!verification) {
      throw new Error('Verification data not found');
    }

    // Generate expected hash
    const filePath = signature.signature_requests?.documents?.file_path;
    if (!filePath) {
      throw new Error('Document not found for this signature');
    }
    const documentHash = await generateDocumentHash(filePath);
    const expectedHash = await generateSignatureHash(
      signature.signature_data || '',
      documentHash,
      verification.timestamp
    );

    // Compare hashes
    const isValid = expectedHash === verification.signature_hash;

    // Check timestamp validity (within 30 days)
    const timestamp = new Date(verification.timestamp);
    const now = new Date();
    const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;
    const isTimestampValid = now.getTime() - timestamp.getTime() <= thirtyDaysInMs;

    return {
      isValid,
      isTimestampValid,
      signature,
      recipient,
      verification,
      documentHash,
    };
  } catch (error) {
    console.error('Error verifying signature:', error);
    throw error;
  }
};

/**
 * Create verification record when a signature is applied
 */
const createVerificationRecord = async (signatureId: string, signatureData: string, documentPath: string, ipAddress: string) => {
  try {
    const timestamp = new Date().toISOString();
    const documentHash = await generateDocumentHash(documentPath);
    const signatureHash = await generateSignatureHash(signatureData, documentHash, timestamp);

    const { data, error } = await supabaseAdmin
      .from('signature_verifications')
      .insert({
        signature_id: signatureId,
        signature_hash,
        document_hash: documentHash,
        timestamp,
        ip_address: ipAddress,
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Error creating verification record:', error);
    throw error;
  }
};

/**
 * Authentication middleware (optional for public verification)
 */
async function authenticateRequest(req: Request): Promise<{ authenticated: boolean; userId?: string }> {
  const authHeader = req.headers.get('Authorization');
  
  if (!authHeader) {
    // Allow public access but log it
    return { authenticated: false };
  }
  
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Unauthorized: Invalid authorization header');
  }
  
  const token = authHeader.substring(7);
  
  if (token !== FUNCTION_SECRET) {
    throw new Error('Unauthorized: Invalid token');
  }
  
  return { authenticated: true };
}

serve(async (req: Request) => {

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsPreflightHeaders });
  }

  try {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const ip = await getClientIP(req);

    // 1. Check request size (max 5MB)
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 5 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Request too large. Maximum size is 5MB' }),
        { 
          status: 413,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // 2. Rate limiting (50 requests per minute per IP)
    const rateLimitResult = await checkRateLimit(ip, 50, 60);
    
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    // 3. Authentication (optional for public verification)
    const { authenticated } = await authenticateRequest(req);
    
    // Log verification attempt
    console.log('Signature verification attempt', {
      authenticated,
      ip,
      timestamp: new Date().toISOString(),
      pathname
    });

    // 4. Route handling
    if (pathname === '/verify' && req.method === 'POST') {
      const body = await req.json();
      const { signatureId } = body;

      if (!signatureId) {
        return new Response(
          JSON.stringify({ error: 'Missing signatureId' }),
          { 
            status: 400,
            headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
          }
        );
      }

      const result = await verifySignature(signatureId);

      return new Response(
        JSON.stringify({
          success: true,
          isValid: result.isValid,
          isTimestampValid: result.isTimestampValid,
          details: {
            signerName: result.signature.signer_name,
            signerEmail: result.signature.signer_email,
            signedAt: result.signature.signed_at,
            documentHash: result.documentHash,
          },
        }),
        { 
          status: 200,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    } else if (pathname === '/create-verification' && req.method === 'POST') {
      // This endpoint requires authentication
      if (!authenticated) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized: Authentication required for this endpoint' }),
          { 
            status: 401,
            headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
          }
        );
      }

      const body = await req.json();
      const { signatureId, signatureData, documentPath } = body;

      if (!signatureId || !signatureData || !documentPath) {
        return new Response(
          JSON.stringify({ error: 'Missing required fields' }),
          { 
            status: 400,
            headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
          }
        );
      }

      const result = await createVerificationRecord(signatureId, signatureData, documentPath, ip);

      return new Response(
        JSON.stringify({
          success: true,
          verificationId: result.id,
        }),
        { 
          status: 200,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    } else if (pathname === '/health' && req.method === 'GET') {
      return new Response(
        JSON.stringify({ status: 'ok' }),
        { 
          status: 200,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    } else {
      return new Response(
        JSON.stringify({ error: 'Not found' }),
        { 
          status: 404,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    }
  } catch (error) {
    console.error('Error in validate-signature:', error);
    
    if (error.message.includes('Unauthorized')) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { 
          status: 401,
          headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
        }
      );
    }
    
    return new Response(
      JSON.stringify({ error: 'Failed to process request' }),
      { 
        status: 500,
        headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});