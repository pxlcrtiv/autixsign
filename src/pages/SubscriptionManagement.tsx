import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from './supabase';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle, CreditCard, FileText, Download, RotateCcw, X } from "lucide-react";
import { useToast } from '@/hooks/use-toast';
import { getErrorMessage } from '@/lib/errorHandler';
import { paystackService, type PaystackCallbackResponse } from '@/services/paystack';
import { Link } from 'react-router-dom';

interface SubscriptionPlan {
  id: string;
  name: string;
  description: string | null;
  price: number; // Price in naira
  billing_period: 'monthly' | 'annual';
  document_limit: number;
  features: string[];
  status: string;
}

interface PaymentTransaction {
  id: string;
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  created_at: string;
  subscription_plan_id: string | null;
}

interface UserSubscription {
  id: string;
  plan_id: string;
  user_id: string;
  status: 'active' | 'cancelled' | 'expired' | 'past_due';
  current_period_start: string;
  current_period_end: string;
  created_at: string;
  updated_at: string;
}

const SubscriptionManagement = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [userSubscription, setUserSubscription] = useState<string | null>(null);
  const [userSubscriptionDetails, setUserSubscriptionDetails] = useState<UserSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [processingPayment, setProcessingPayment] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  useEffect(() => {
    if (user) {
      fetchSubscriptionData();
    }
  }, [user]);

  const fetchSubscriptionData = async () => {
    if (!user) return;
    
    try {
      setLoading(true);
      
      // Fetch subscription plans
      const { data: plansData, error: plansError } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('status', 'active')
        .order('price', { ascending: true });

      if (plansError) throw plansError;

      // Fetch user's payment transactions
      const { data: transactionsData, error: transactionsError } = await supabase
        .from('payment_transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (transactionsError) throw transactionsError;

      // Fetch user's subscription status and details
      const { data: profile } = await supabase
        .from('profiles')
        .select('subscription_status')
        .eq('id', user.id)
        .single();

      // Fetch user's subscription details (if available)
      // In this implementation, we'll use profile data until we have dedicated subscription records
      const { data: subscriptionData } = await supabase
        .from('payment_transactions')
        .select('*, subscription_plans(*)')
        .eq('user_id', user.id)
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(1);

      setPlans(plansData || []);
      setTransactions(transactionsData || []);
      setUserSubscription(profile?.subscription_status || 'free');
      
      if (subscriptionData && subscriptionData.length > 0) {
        // Create a virtual subscription object based on the last transaction
        const lastTransaction = subscriptionData[0];
        const plan = lastTransaction?.subscription_plans;
        
        if (lastTransaction && plan) {
          // Calculate end period (30 days for monthly, 365 for annual)
          const startDate = new Date(lastTransaction.created_at);
          const daysToAdd = plan.billing_period === 'annual' ? 365 : 30;
          const endDate = new Date(startDate);
          endDate.setDate(startDate.getDate() + daysToAdd);
          
          setUserSubscriptionDetails({
            id: lastTransaction.id,
            plan_id: plan.id,
            user_id: user.id,
            status: (profile?.subscription_status === 'cancelled' || profile?.subscription_status === 'expired') 
              ? profile.subscription_status as 'cancelled' | 'expired' 
              : 'active',
            current_period_start: lastTransaction.created_at,
            current_period_end: endDate.toISOString(),
            created_at: lastTransaction.created_at,
            updated_at: lastTransaction.created_at
          });
        }
      }
    } catch (error) {
      toast({
        title: "Error loading subscription data",
        description: getErrorMessage(error),
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    if (!user) {
      toast({
        title: "Please sign in to subscribe",
        variant: "destructive"
      });
      return;
    }

    try {
      setProcessingPayment(plan.id);
      
      // Create a unique reference for this transaction
      const reference = paystackService.generateReference();
      
      // Prepare payment data
      const paymentData = {
        email: user.email ?? '',
        amount: plan.price * 100, // Convert to kobo
        reference: reference,
        plan: plan.id,
        currency: 'NGN',
        metadata: {
          userId: user.id,
          planId: plan.id,
          email: user.email,
          billing_period: plan.billing_period
        },
        callback: async (response: PaystackCallbackResponse) => {
          // Payment successful - show success message
          toast({
            title: "Payment successful!",
            description: `You've successfully subscribed to ${plan.name}. Reference: ${response.reference}`
          });
          
          // Refresh billing data to reflect changes
          await fetchSubscriptionData();
          setProcessingPayment(null);
        },
        onClose: () => {
          // Payment closed - user cancelled
          toast({
            title: "Payment cancelled",
            description: "Your payment was cancelled."
          });
          setProcessingPayment(null);
        }
      };

      // Initialize payment with Paystack
      paystackService.initializePayment(paymentData);
    } catch (error) {
      toast({
        title: "Payment error",
        description: getErrorMessage(error),
        variant: "destructive"
      });
      setProcessingPayment(null);
    }
  };

  const handleCancelSubscription = async () => {
    if (!user) return;

    try {
      setCancelling(true);
      
      // Call the Supabase function to update subscription status
      const { error } = await supabase.functions.invoke('update-user-subscription', {
        body: { newStatus: 'cancelled' }
      });
      
      if (error) throw error;
      
      toast({
        title: "Subscription cancelled",
        description: "Your subscription has been cancelled. You can still access your account until the end of the current billing period."
      });
      
      // Close dialog and refresh data
      setCancelDialogOpen(false);
      
      // Update local state
      setUserSubscription('cancelled');
      if (userSubscriptionDetails) {
        setUserSubscriptionDetails({
          ...userSubscriptionDetails,
          status: 'cancelled'
        });
      }
    } catch (error) {
      toast({
        title: "Error cancelling subscription",
        description: getErrorMessage(error),
        variant: "destructive"
      });
    } finally {
      setCancelling(false);
    }
  };

  const handleReactivateSubscription = async (planId: string) => {
    if (!user) return;

    try {
      // Find the plan the user wants to reactivate
      const plan = plans.find(p => p.id === planId);
      if (!plan) return;

      // Redirect to billing page to select a plan
      toast({
        title: "Reactivation required",
        description: "Please select a plan to reactivate your subscription"
      });
      // In a real app, we'd redirect to billing/plan selection
    } catch (error) {
      toast({
        title: "Error reactivating subscription",
        description: getErrorMessage(error),
        variant: "destructive"
      });
    }
  };

  const handleDownloadInvoice = (transaction: PaymentTransaction) => {
    // In a real implementation, this would download an invoice
    // For now, just show a toast
    toast({
      title: "Invoice Download",
      description: `Invoice for transaction ${transaction.id} would be downloaded`
    });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'default';
      case 'cancelled': return 'secondary';
      case 'expired': return 'destructive';
      case 'pending': return 'secondary';
      case 'failed': return 'destructive';
      case 'refunded': return 'outline';
      default: return 'outline';
    }
  };

  const isSubscriptionActive = userSubscription && 
    userSubscription !== 'cancelled' && 
    userSubscription !== 'expired' && 
    userSubscription !== 'free';

  const subscriptionEndDate = userSubscriptionDetails 
    ? new Date(userSubscriptionDetails.current_period_end).toLocaleDateString() 
    : 'N/A';

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background py-8">
      <div className="container mx-auto px-4">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Subscription Management</h1>
            <p className="text-muted-foreground">
              Manage your subscription plan and payment information
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/billing">← Back to Billing</Link>
          </Button>
        </div>

        {/* Current Subscription Status Card */}
        <Card className="bg-gradient-card shadow-card mb-8">
          <CardHeader>
            <CardTitle>Current Plan</CardTitle>
            <CardDescription>
              Your current subscription status and access details
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col md:flex-row items-center justify-between">
              <div className="mb-4 md:mb-0">
                <div className="flex items-center">
                  <h3 className="text-2xl font-bold capitalize text-foreground">
                    {userSubscription?.replace('_', ' ')} Plan
                  </h3>
                  <Badge 
                    variant={isSubscriptionActive ? 'default' : 'secondary'}
                    className="ml-4"
                  >
                    {isSubscriptionActive ? 'Active' : userSubscription?.replace('_', ' ')}
                  </Badge>
                </div>
                
                {userSubscriptionDetails && (
                  <div className="mt-2 text-sm text-muted-foreground">
                    <p>Current billing period: {new Date(userSubscriptionDetails.current_period_start).toLocaleDateString()} - {subscriptionEndDate}</p>
                  </div>
                )}
                
                <p className="text-sm text-muted-foreground mt-2 max-w-md">
                  {(() => {
                    const plan = plans.find(p => 
                      p.billing_period === userSubscription || 
                      (userSubscription === 'free' && p.name.toLowerCase().includes('free'))
                    );
                    if (plan) {
                      return plan.description;
                    }
                    return "Access to basic features with limited documents per month";
                  })()}
                </p>
              </div>
              
              <div className="flex space-x-2">
                {!isSubscriptionActive && userSubscription !== 'free' && (
                  <Button 
                    variant="outline"
                    onClick={() => handleReactivateSubscription(plans[0]?.id || '')}
                  >
                    Reactivate
                  </Button>
                )}
                
                {isSubscriptionActive && (
                  <Button 
                    variant="destructive"
                    onClick={() => setCancelDialogOpen(true)}
                  >
                    Cancel Subscription
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Subscription Plans */}
        <Card className="bg-gradient-card shadow-card mb-8">
          <CardHeader>
            <CardTitle>Choose a Plan</CardTitle>
            <CardDescription>
              Select a plan that fits your document signing needs
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((plan) => (
                <Card 
                  key={plan.id} 
                  className={`bg-gradient-card shadow-card border-2 ${
                    userSubscription === (plan.billing_period === 'annual' ? 'annual' : 'monthly') 
                      ? 'border-primary' 
                      : 'border-border'
                  }`}
                >
                  <CardHeader className="text-center">
                    <h3 className="text-2xl font-bold text-foreground">{plan.name}</h3>
                    <div className="mt-4">
                      <span className="text-4xl font-bold text-foreground">₦{plan.price}</span>
                      <span className="text-muted-foreground">/{plan.billing_period}</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">{plan.description}</p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <ul className="space-y-2">
                      {plan.features.map((feature, idx) => (
                        <li key={idx} className="flex items-center">
                          <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                          <span className="text-sm text-foreground">{feature}</span>
                        </li>
                      ))}
                      <li className="flex items-center">
                        <FileText className="h-4 w-4 text-primary mr-2" />
                        <span className="text-sm text-foreground">
                          {plan.document_limit} documents per month
                        </span>
                      </li>
                    </ul>
                    <Button 
                      className="w-full bg-gradient-primary hover:opacity-90 transition-smooth"
                      onClick={() => handleSubscribe(plan)}
                      disabled={processingPayment === plan.id || 
                               (userSubscription === (plan.billing_period === 'annual' ? 'annual' : 'monthly'))}
                    >
                      {processingPayment === plan.id ? (
                        <>
                          <RotateCcw className="mr-2 h-4 w-4 animate-spin" />
                          Processing...
                        </>
                      ) : userSubscription === (plan.billing_period === 'annual' ? 'annual' : 'monthly') ? (
                        "Current Plan"
                      ) : (
                        `Subscribe to ${plan.name}`
                      )}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Payment History */}
        <Card className="bg-gradient-card shadow-card">
          <CardHeader>
            <CardTitle>Payment History</CardTitle>
            <CardDescription>
              Your recent payment transactions
            </CardDescription>
          </CardHeader>
          <CardContent>
            {transactions.length === 0 ? (
              <div className="text-center py-8">
                <CreditCard className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-medium text-foreground mb-2">No payment history</h3>
                <p className="text-muted-foreground">
                  Your payment transactions will appear here after making a purchase
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {transactions.map((transaction) => (
                  <div 
                    key={transaction.id} 
                    className="flex items-center justify-between p-4 border border-border rounded-lg"
                  >
                    <div className="flex items-center space-x-4">
                      <div className="bg-primary/10 p-3 rounded-lg">
                        <CreditCard className="h-6 w-6 text-primary" />
                      </div>
                      <div>
                        <div className="font-medium text-foreground">
                          ₦{transaction.amount.toFixed(2)}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {new Date(transaction.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center space-x-4">
                      <Badge variant={getStatusColor(transaction.status)}>
                        {transaction.status}
                      </Badge>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handleDownloadInvoice(transaction)}
                      >
                        <Download className="h-4 w-4 mr-2" />
                        Invoice
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cancel Subscription Dialog */}
        <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cancel Subscription</DialogTitle>
              <DialogDescription>
                Are you sure you want to cancel your subscription? You will still have access until the end of the current billing period.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                After cancellation:
              </p>
              <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                <li>You'll retain access until {subscriptionEndDate}</li>
                <li>Your account will be downgraded to the free plan after this date</li>
                <li>You can reactivate anytime with a new subscription</li>
              </ul>
            </div>
            <DialogFooter className="flex space-x-2">
              <Button 
                variant="outline" 
                onClick={() => setCancelDialogOpen(false)}
                disabled={cancelling}
              >
                Keep Subscription
              </Button>
              <Button 
                variant="destructive" 
                onClick={handleCancelSubscription}
                disabled={cancelling}
              >
                {cancelling ? (
                  <>
                    <RotateCcw className="mr-2 h-4 w-4 animate-spin" />
                    Cancelling...
                  </>
                ) : (
                  <>
                    <X className="mr-2 h-4 w-4" />
                    Cancel Subscription
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default SubscriptionManagement;