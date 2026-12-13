import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { createClient } from '@supabase/supabase-js';
import { cors } from 'hono/cors';
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";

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

// Request body accepted by this endpoint
interface VoidSignatureRequestBody {
  requestId: string;
}

// Validate request body
const validateRequest = (request: VoidSignatureRequestBody) => {
  const { requestId } = request;
  if (!requestId) {
    return { valid: false, error: 'Missing required field: requestId' };
  }
  return { valid: true };
};

// Get user from authorization header
const getUserFromAuth = async (authHeader?: string) => {
  if (!authHeader) {
    throw new Error('Authorization header is required');
  }

  const token = authHeader.replace('Bearer ', '');
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) {
      throw new Error('Invalid or expired authentication token');
    }
    return data.user;
  } catch (error) {
    throw new Error('Authentication failed: ' + (error as Error).message);
  }
};

// Update signature request status to voided
const voidSignatureRequest = async (requestId: string, userId: string) => {
  // First, check if the user owns this signature request
  const { data: request, error: requestError } = await supabaseAdmin
    .from('signature_requests')
    .select('id, sender_id, status')
    .eq('id', requestId)
    .eq('sender_id', userId)
    .single();

  if (requestError) {
    throw new Error('Signature request not found or you do not have permission to void it');
  }

  // Check if the request is already completed or voided
  if (request.status === 'completed' || request.status === 'voided') {
    throw new Error('This signature request cannot be voided');
  }

  // Update the signature request status to voided
  const { error: updateError } = await supabaseAdmin
    .from('signature_requests')
    .update({
      status: 'voided',
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .eq('sender_id', userId);

  if (updateError) {
    throw new Error('Failed to void signature request: ' + updateError.message);
  }

  // Update all associated signature recipients status to voided
  const { error: recipientsError } = await supabaseAdmin
    .from('signature_recipients')
    .update({
      status: 'voided',
      updated_at: new Date().toISOString(),
    })
    .eq('signature_request_id', requestId);

  if (recipientsError) {
    console.error('Failed to update recipients:', recipientsError);
    // Continue even if recipients update fails
  }

  return { success: true, message: 'Signature request voided successfully' };
};

// Main handler
app.post('/', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    const user = await getUserFromAuth(authHeader);
    
    // Check rate limiting (20 requests per minute per user)
    const rateLimitResult = await checkRateLimit(user.id, 20, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }
    
    const requestBody = await c.req.json();
    
    const validation = validateRequest(requestBody);
    if (!validation.valid) {
      return c.json({ error: validation.error }, 400);
    }

    const result = await voidSignatureRequest(requestBody.requestId, user.id);
    return c.json(result, 200);
  } catch (error) {
    console.error('Error voiding signature request:', error);
    return c.json({ error: (error as Error).message }, 500);
  }
});

// Health check endpoint
app.get('/health', (c) => {
  return c.json({ status: 'ok' });
});

serve(app);

export default app;