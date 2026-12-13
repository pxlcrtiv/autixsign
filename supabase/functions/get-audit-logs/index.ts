import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";
import { corsHeadersWithMethods as corsPreflightHeaders } from "../_shared/cors.ts";
import { resolveUserByToken } from "../_shared/auth.ts";

// Initialize Supabase client
const supabaseClient = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
);


// Maximum records per request
const MAX_RECORDS_PER_REQUEST = 100;

// Main handler
const handler = async (req: Request) => {
  // Handle OPTIONS requests for CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsPreflightHeaders });
  }

  try {
    const { pathname } = new URL(req.url);

    // Get audit logs for a specific signature request
    if (pathname === '/request-logs') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(
          JSON.stringify({ error: 'Authorization header is required' }),
          { status: 401, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const body = await req.json();
      const { signatureRequestId, page = 1, limit = 50 } = body;

      if (!signatureRequestId) {
        return new Response(
          JSON.stringify({ error: 'signatureRequestId is required' }),
          { status: 400, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Validate pagination parameters
      const validatedLimit = Math.min(Math.max(1, limit), MAX_RECORDS_PER_REQUEST);
      const validatedPage = Math.max(1, page);

      // Verify the user has access to this signature request
      const hasAccess = await verifyUserAccessToSignatureRequest(signatureRequestId, req.headers.get('Authorization'));
      if (!hasAccess) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized access to signature request' }),
          { status: 403, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Get user ID for rate limiting
      const authBearer = authHeader.replace('Bearer ', '');
      const user = await resolveUserByToken(authBearer, supabaseClient);
      if (!user) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized' }),
          { status: 401, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Check rate limiting (20 requests per minute per user)
      const rateLimitResult = await checkRateLimit(user.id, 20, 60);
      if (!rateLimitResult.allowed) {
        return sendRateLimitResponse(rateLimitResult);
      }

      // Get audit logs for the request with pagination
      const logs = await getAuditLogsForRequest(signatureRequestId, validatedPage, validatedLimit);

      return new Response(
        JSON.stringify(logs),
        { headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get detailed audit log by ID
    if (pathname === '/log-detail') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(
          JSON.stringify({ error: 'Authorization header is required' }),
          { status: 401, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const body = await req.json();
      const { logId } = body;

      if (!logId) {
        return new Response(
          JSON.stringify({ error: 'logId is required' }),
          { status: 400, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Verify the user has access to the signature request associated with this log
      const { data: log, error: logError } = await supabaseClient
        .from('audit_logs')
        .select('signature_request_id')
        .eq('id', logId)
        .single();

      if (logError || !log) {
        return new Response(
          JSON.stringify({ error: 'Log not found' }),
          { status: 404, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const hasAccess = await verifyUserAccessToSignatureRequest(log.signature_request_id, req.headers.get('Authorization'));
      if (!hasAccess) {
        return new Response(
          JSON.stringify({ error: 'Unauthorized access to audit log' }),
          { status: 403, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Get detailed log information
      const logDetail = await getAuditLogDetail(logId);

      return new Response(
        JSON.stringify(logDetail),
        { headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Health check endpoint
    if (pathname === '/health') {
      return new Response(
        JSON.stringify({ status: 'ok' }),
        { headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Not found' }),
      { status: 404, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in get-audit-logs function:', error);
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? error.message
        : undefined;
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsPreflightHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

// Verify user access to a signature request
async function verifyUserAccessToSignatureRequest(signatureRequestId: string, authHeader: string | null) {
  if (!authHeader) {
    return false;
  }

  // Get the authenticated user
  const authBearer = authHeader.replace('Bearer ', '');
  const user = await resolveUserByToken(authBearer, supabaseClient);

  if (!user) {
    return false;
  }

  // Check if user is the sender of the request or a recipient
  const { data: request, error: requestError } = await supabaseClient
    .from('signature_requests')
    .select('sender_id')
    .eq('id', signatureRequestId)
    .single();

  if (requestError || !request) {
    return false;
  }

  // User has access if they are the sender
  if (request.sender_id === user.id) {
    return true;
  }

  // Check if user is a recipient of the signature request
  const { data: recipient, error: recipientError } = await supabaseClient
    .from('signature_recipients')
    .select('id')
    .eq('signature_request_id', signatureRequestId)
    .eq('user_id', user.id)
    .single();

  if (!recipientError && recipient) {
    return true;
  }

  // Check if user is an admin
  const { data: userRole, error: roleError } = await supabaseClient
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'admin')
    .single();

  if (!roleError && userRole) {
    return true;
  }

  return false;
}

// Audit log row including the embedded user information selected below
interface AuditLogRow {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
  details: unknown;
  ip_address: string | null;
  user_agent: string | null;
  users: {
    full_name: string | null;
    email: string | null;
  } | null;
}

// Get all audit logs for a specific signature request with pagination
async function getAuditLogsForRequest(signatureRequestId: string, page: number = 1, limit: number = 50) {
  try {
    // Fetch the signature request first to ensure it exists
    const { data: signatureRequest, error: requestError } = await supabaseClient
      .from('signature_requests')
      .select('id, title, status')
      .eq('id', signatureRequestId)
      .single();

    if (requestError || !signatureRequest) {
      throw new Error('Signature request not found');
    }

    // Calculate pagination offset
    const offset = (page - 1) * limit;

    // Fetch audit logs with user information and pagination
    const { data: logs, error: logsError } = await supabaseClient
      .from('audit_logs')
      .select(`
        id,
        action,
        entity_type,
        entity_id,
        created_at,
        details,
        ip_address,
        user_agent,
        users:user_id(
          full_name,
          email
        )
      `)
      .eq('signature_request_id', signatureRequestId)
      .order('created_at', { ascending: true })
      .range(offset, offset + limit - 1);

    // Get total count for pagination
    const { count, error: countError } = await supabaseClient
      .from('audit_logs')
      .select('*', { count: 'exact', head: true })
      .eq('signature_request_id', signatureRequestId);

    if (logsError) {
      throw logsError;
    }

    // Format logs for better readability
    const formattedLogs = logs.map((log: AuditLogRow) => ({
      id: log.id,
      action: log.action,
      entityType: log.entity_type,
      entityId: log.entity_id,
      timestamp: log.created_at,
      formattedTimestamp: formatDate(log.created_at),
      details: log.details,
      ipAddress: log.ip_address,
      userAgent: log.user_agent,
      user: log.users ? {
        name: log.users.full_name,
        email: log.users.email
      } : null,
      displayUser: getDisplayUser(log),
      displayAction: getDisplayAction(log.action),
      actionCategory: categorizeAction(log.action)
    }));

    return {
      success: true,
      signatureRequest: {
        id: signatureRequest.id,
        title: signatureRequest.title,
        status: signatureRequest.status
      },
      logs: formattedLogs,
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit)
      }
    };
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    throw error;
  }
}

// Get detailed information about a specific audit log
async function getAuditLogDetail(logId: string) {
  try {
    const { data: log, error } = await supabaseClient
      .from('audit_logs')
      .select(`
        id,
        action,
        entity_type,
        entity_id,
        created_at,
        details,
        ip_address,
        user_agent,
        signature_requests(
          id,
          title,
          sender_id
        ),
        users:user_id(
          full_name,
          email
        )
      `)
      .eq('id', logId)
      .single();

    if (error || !log) {
      throw new Error('Audit log not found');
    }

    return {
      success: true,
      log: {
        id: log.id,
        action: log.action,
        entityType: log.entity_type,
        entityId: log.entity_id,
        timestamp: log.created_at,
        formattedTimestamp: formatDate(log.created_at),
        details: log.details,
        ipAddress: log.ip_address,
        userAgent: parseUserAgent(log.user_agent),
        user: log.users ? {
          name: log.users.full_name,
          email: log.users.email
        } : null,
        signatureRequest: log.signature_requests ? {
          id: log.signature_requests.id,
          title: log.signature_requests.title
        } : null,
        displayUser: getDisplayUser(log),
        displayAction: getDisplayAction(log.action)
      }
    };
  } catch (error) {
    console.error('Error fetching audit log detail:', error);
    throw error;
  }
}

// Helper functions

// Format date for display
function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short'
    }).format(date);
  } catch {
    return dateString;
  }
}

// Get display user information
function getDisplayUser(log: AuditLogRow): string {
  if (log.users && log.users.full_name) {
    return log.users.full_name;
  } else if (log.users && log.users.email) {
    return log.users.email;
  } else if (log.ip_address) {
    return log.ip_address;
  } else {
    return 'System';
  }
}

// Map technical action names to user-friendly display names
function getDisplayAction(action: string): string {
  const actionMap: Record<string, string> = {
    'request_sent': 'Document sent for signature',
    'document_signed': 'Document signed',
    'document_viewed': 'Document viewed',
    'reminder_sent': 'Reminder email sent',
    'audit_trail_generated': 'Audit trail generated',
    'document_processed': 'Document processed',
    'signature_request_voided': 'Signature request voided',
    'document_cancelled': 'Document cancelled',
    'document_expired': 'Document expired',
    'signature_request_resend': 'Signature request resent',
    'signature_declined': 'Signature declined'
  };

  return actionMap[action] || action.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

// Categorize actions for filtering
function categorizeAction(action: string): string {
  const categories: Record<string, string> = {
    'request_sent': 'document',
    'document_signed': 'signature',
    'document_viewed': 'access',
    'reminder_sent': 'notification',
    'audit_trail_generated': 'system',
    'document_processed': 'system',
    'signature_request_voided': 'document',
    'document_cancelled': 'document',
    'document_expired': 'document',
    'signature_request_resend': 'document',
    'signature_declined': 'signature'
  };

  return categories[action] || 'general';
}

// Parse user agent string into more readable format
function parseUserAgent(userAgent: string | null): object | null {
  if (!userAgent) return null;

  try {
    // Simple user agent parsing
    let browser = 'Unknown';
    let version = 'Unknown';
    let os = 'Unknown';

    // Check for common browsers
    if (userAgent.includes('Chrome')) {
      browser = 'Chrome';
      const match = userAgent.match(/Chrome\/([0-9]+)/);
      version = match ? match[1] : version;
    } else if (userAgent.includes('Firefox')) {
      browser = 'Firefox';
      const match = userAgent.match(/Firefox\/([0-9]+)/);
      version = match ? match[1] : version;
    } else if (userAgent.includes('Safari')) {
      browser = 'Safari';
      const match = userAgent.match(/Version\/([0-9]+)/);
      version = match ? match[1] : version;
    } else if (userAgent.includes('Edge')) {
      browser = 'Edge';
      const match = userAgent.match(/Edge\/([0-9]+)/);
      version = match ? match[1] : version;
    }

    // Check for operating systems
    if (userAgent.includes('Windows')) {
      os = 'Windows';
    } else if (userAgent.includes('Macintosh')) {
      os = 'macOS';
    } else if (userAgent.includes('Linux')) {
      os = 'Linux';
    } else if (userAgent.includes('iPhone')) {
      os = 'iOS';
    } else if (userAgent.includes('Android')) {
      os = 'Android';
    }

    return {
      browser,
      version,
      os,
      raw: userAgent
    };
  } catch (error) {
    console.error('Error parsing user agent:', error);
    return { raw: userAgent };
  }
}

serve(handler);