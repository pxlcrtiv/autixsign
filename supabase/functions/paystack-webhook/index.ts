import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyPaystackSignature } from "../_shared/verifyPaystackSignature.ts";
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
    // Check request size (max 1MB for webhooks)
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength) > 1 * 1024 * 1024) {
      return new Response(
        JSON.stringify({ error: 'Request too large. Maximum size is 1MB' }),
        { 
          status: 413,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Rate limiting for webhooks (100 requests per minute globally)
    const rateLimitResult = await checkRateLimit('global:webhook', 100, 60);
    
    if (!rateLimitResult.allowed) {
      return sendRateLimitResponse(rateLimitResult);
    }

    // Get the event payload and signature
    const payload = await req.text();
    const signature = req.headers.get('x-paystack-signature');

    // Verify the signature
    const secret = Deno.env.get('PAYSTACK_SECRET_KEY');
    if (!secret) {
      console.error('PAYSTACK_SECRET_KEY not set in environment');
      return new Response(
        JSON.stringify({ error: 'Paystack secret key not configured' }), 
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    if (!signature || !(await verifyPaystackSignature(payload, signature, secret))) {
      return new Response(
        JSON.stringify({ error: 'Invalid signature' }), 
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Parse the event
    const event = JSON.parse(payload);

    // Replay attack prevention: Check event timestamp
    const eventTimestamp = new Date(event.created_at || event.paidAt);
    const now = new Date();
    const maxTimeDifference = 5 * 60 * 1000; // 5 minutes

    if (now.getTime() - eventTimestamp.getTime() > maxTimeDifference) {
      console.error('Event too old, possible replay attack:', event.id);
      return new Response(
        JSON.stringify({ error: 'Event too old' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Handle charge.success event
    if (event.event === 'charge.success') {
      const data = event.data;
      
      // Extract relevant information from the event
      const { reference, customer, amount, plan, channel } = data;
      const { email } = customer;
      
      // Find user by email
      const { data: users, error: userError } = await supabaseClient
        .from('profiles')
        .select('id, subscription_status')
        .eq('email', email)
        .limit(1);

      if (userError || !users || users.length === 0) {
        console.error('User not found for email:', email);
        return new Response(
          JSON.stringify({ error: `User not found for email: ${email}` }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const userId = users[0].id;

      // Get plan details if a subscription plan was used
      let planDetails = null;
      if (plan) {
        const { data: plans, error: planError } = await supabaseClient
          .from('subscription_plans')
          .select('*')
          .eq('id', plan.id)
          .single();

        if (!planError && plans) {
          planDetails = plans;
        }
      }

      // Check if transaction already exists to prevent duplicate processing
      const { data: existingTransaction } = await supabaseClient
        .from('payment_transactions')
        .select('id')
        .eq('stripe_payment_intent_id', reference) // Using reference as identifier
        .single();

      if (existingTransaction) {
        console.log('Duplicate transaction detected:', reference);
        return new Response(
          JSON.stringify({ 
            message: 'Transaction already processed', 
            reference: reference 
          }),
          { 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 200
          }
        );
      }

      // Create payment transaction record
      const { error: transactionError } = await supabaseClient
        .from('payment_transactions')
        .insert([{
          user_id: userId,
          amount: amount / 100, // Convert kobo to currency unit
          currency: data.currency || 'NGN',
          payment_method: channel,
          status: 'completed',
          stripe_payment_intent_id: reference, // Using reference as identifier
          subscription_plan_id: planDetails?.id || null,
          created_at: new Date().toISOString()
        }]);

      if (transactionError) {
        console.error('Error creating payment transaction:', transactionError);
        return new Response(
          JSON.stringify({ error: 'Failed to create payment transaction' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Determine new subscription status based on the plan
      let newSubscriptionStatus = users[0].subscription_status || 'free';
      if (planDetails) {
        // If it's a recurring plan, set the appropriate status
        newSubscriptionStatus = planDetails.billing_period === 'annual' ? 'annual' : 'monthly';
      } else {
        // For one-time payments, we might still upgrade to premium
        // depending on the amount paid
        if (amount >= 50000) { // 500 naira in kobo - adjust as needed
          newSubscriptionStatus = 'monthly';
        }
      }

      // Update the user's profile with new subscription status
      const { error: profileUpdateError } = await supabaseClient
        .from('profiles')
        .update({ 
          subscription_status: newSubscriptionStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', userId);

      if (profileUpdateError) {
        console.error('Error updating profile:', profileUpdateError);
        return new Response(
          JSON.stringify({ error: 'Failed to update subscription status' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Log successful payment processing
      console.log(`Payment processed successfully for user ${email}, reference: ${reference}, amount: ${amount / 100}`);

      return new Response(
        JSON.stringify({ 
          success: true, 
          message: 'Payment processed successfully',
          reference: reference
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200
        }
      );
    }

    // Respond to other event types we're not interested in
    return new Response(
      JSON.stringify({ message: 'Event received but not processed' }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );
  } catch (error) {
    console.error('Error processing Paystack webhook:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
};

// Start the server
serve(handler);