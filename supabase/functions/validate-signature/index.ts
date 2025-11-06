import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { createClient } from '@supabase/supabase-js';
import { crypto } from 'crypto';
import { cors } from 'hono/cors';

export const corsOptions = {
  origin: ['http://localhost:3000', 'https://your-deployed-app.com'],
  allowHeaders: ['Content-Type', 'Authorization'],
  methods: ['POST', 'OPTIONS'],
};

const app = new Hono();
app.use('*', cors(corsOptions));

// Initialize Supabase client
const supabaseAdmin = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// Generate a cryptographic hash for a signature
const generateSignatureHash = (signatureData: string, documentHash: string, timestamp: string) => {
  if (!process.env.SIGNATURE_SECRET) {
  throw new Error('SIGNATURE_SECRET environment variable is required');
}
const hmac = crypto.createHmac('sha256', process.env.SIGNATURE_SECRET);
  hmac.update(signatureData + documentHash + timestamp);
  return hmac.digest('hex');
};

// Generate a hash for a document
const generateDocumentHash = (filePath: string) => {
  // In a real implementation, we would read the file content and generate a hash
  // For now, we'll use a placeholder based on the file path
  const hash = crypto.createHash('sha256');
  hash.update(filePath);
  return hash.digest('hex');
};

// Verify a signature
const verifySignature = async (signatureId: string) => {
  try {
    // Get signature data
    const { data: signature, error: signatureError } = await supabaseAdmin
      .from('signatures')
      .select('*, documents(file_path)')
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
    const documentHash = generateDocumentHash(signature.documents.file_path);
    const expectedHash = generateSignatureHash(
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

// Create verification record when a signature is applied
const createVerificationRecord = async (signatureId: string, signatureData: string, documentPath: string) => {
  try {
    const timestamp = new Date().toISOString();
    const documentHash = generateDocumentHash(documentPath);
    const signatureHash = generateSignatureHash(signatureData, documentHash, timestamp);

    const { data, error } = await supabaseAdmin
      .from('signature_verifications')
      .insert({
        signature_id: signatureId,
        signature_hash,
        document_hash: documentHash,
        timestamp,
        ip_address: 'unknown', // Would be set from request headers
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

// Verify signature endpoint
app.post('/verify', async (c) => {
  try {
    const { signatureId } = await c.req.json();

    if (!signatureId) {
      return c.json({ error: 'Missing signatureId' }, 400);
    }

    const result = await verifySignature(signatureId);

    return c.json({
      success: true,
      isValid: result.isValid,
      isTimestampValid: result.isTimestampValid,
      details: {
        signerName: result.signature.signer_name,
        signerEmail: result.signature.signer_email,
        signedAt: result.signature.signed_at,
        documentHash: result.documentHash,
      },
    }, 200);
  } catch (error) {
    console.error('Error in verify endpoint:', error);
    return c.json({ error: (error as Error).message }, 500);
  }
});

// Create verification record endpoint (called by complete-signature)
app.post('/create-verification', async (c) => {
  try {
    const { signatureId, signatureData, documentPath } = await c.req.json();

    if (!signatureId || !signatureData || !documentPath) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const result = await createVerificationRecord(signatureId, signatureData, documentPath);

    return c.json({
      success: true,
      verificationId: result.id,
    }, 200);
  } catch (error) {
    console.error('Error in create-verification endpoint:', error);
    return c.json({ error: (error as Error).message }, 500);
  }
});

// Health check endpoint
app.get('/health', (c) => {
  return c.json({ status: 'ok' });
});

serve(app);

export default app;