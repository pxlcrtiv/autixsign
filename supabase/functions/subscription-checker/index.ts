import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkRateLimit, sendRateLimitResponse } from "../_shared/rateLimiter.ts";

// Create a Supabase client
const supabaseClient = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

// CORS headers
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

// Main handler function
const handler = async (req: Request) => {
  // Handle OPTIONS request for CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Only allow requests from internal system (for cron job)
    // In a real implementation, add an authorization header check
    const authHeader = req.headers.get('Authorization');
    const expectedAuth = Deno.env.get('FUNCTION_SECRET');
    
    if (!authHeader || authHeader !== `Bearer ${expectedAuth}`) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }), 
        { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Check rate limiting (10 requests per minute for cron calls)
    const rateLimitResult = await checkRateLimit('subscription-checker', 10, 60);
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    const { action } = await req.json();

    if (action === 'check_subscriptions') {
      // Process expired subscriptions
      const result = await checkExpiredSubscriptions();
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: 'Subscription check completed', 
          processed: result.processed,
          errors: result.errors 
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200
        }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Invalid action' }),
      { 
        status: 400, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  } catch (error) {
    console.error('Error in subscription-checker function:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
};

// Function to check for expired subscriptions and update their status
async function checkExpiredSubscriptions() {
  const errors: string[] = [];
  let processed = 0;

  try {
    // In a real implementation with proper subscription records, we would:
    // 1. Find subscriptions that have expired (current_period_end < now)
    // 2. Update user's subscription status to 'expired'
    // For now, we'll look at payment_transactions as a proxy
    
    // Get users with completed payments where the billing period has passed
    const { data: transactions } = await supabaseClient
      .from('payment_transactions')
      .select(`
        *,
        profiles (id, subscription_status)
      `)
      .eq('status', 'completed')
      .order('created_at', { ascending: false });

    if (!transactions || transactions.length === 0) {
      return { processed, errors };
    }

    // For this simplified version, we'll check if it's been more than a billing period since the last payment
    const now = new Date();
    
    for (const transaction of transactions) {
      if (!transaction.profiles) continue;
      
      // Get the subscription plan to determine the billing period
      if (transaction.subscription_plan_id) {
        const { data: plan } = await supabaseClient
          .from('subscription_plans')
          .select('billing_period')
          .eq('id', transaction.subscription_plan_id)
          .single();
          
        if (plan) {
          const paymentDate = new Date(transaction.created_at);
          let expirationDate: Date;
          
          if (plan.billing_period === 'annual') {
            expirationDate = new Date(paymentDate);
            expirationDate.setFullYear(paymentDate.getFullYear() + 1);
          } else {
            // monthly
            expirationDate = new Date(paymentDate);
            expirationDate.setMonth(paymentDate.getMonth() + 1);
          }
          
          // If the current time is past the expiration date
          if (now > expirationDate && transaction.profiles.subscription_status !== 'free') {
            // Update the user's subscription status to expired
            const { error } = await supabaseClient
              .from('profiles')
              .update({ 
                subscription_status: 'expired',
                updated_at: new Date().toISOString()
              })
              .eq('id', transaction.profiles.id);
              
            if (error) {
              errors.push(`Error updating user ${transaction.profiles.id}: ${error.message}`);
            } else {
              processed++;
            }
          }
        }
      }
    }
    
    return { processed, errors };
  } catch (error) {
    errors.push(`General error: ${error.message}`);
    return { processed, errors };
  }
}

// Start the server
serve(handler);