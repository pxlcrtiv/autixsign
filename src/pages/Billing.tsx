import { useState, useEffect } from 'react';
import { Link } from "react-router-dom";
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckCircle, CreditCard, Clock, Star, Users, FileText, Download, Zap, Shield, RotateCcw } from "lucide-react";
import { useToast } from '@/hooks/use-toast';
import { paystackService } from '@/services/paystack';

interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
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
  subscription_plan_id?: string;
}

const Billing = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [userSubscription, setUserSubscription] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [processingPayment, setProcessingPayment] = useState<string | null>(null);

  useEffect(() => {
    fetchBillingData();
  }, [user]);

  const fetchBillingData = async () => {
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

      // Fetch user's subscription status
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('subscription_status')
        .eq('id', user.id)
        .single();

      if (profileError) throw profileError;

      setPlans(plansData || []);
      setTransactions(transactionsData || []);
      setUserSubscription(profile?.subscription_status || 'free');
    } catch (error: any) {
      toast({
        title: "Error loading billing data",
        description: error.message,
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
        email: user.email,
        amount: plan.price * 100, // Convert to kobo
        reference: reference,
        plan: plan.id, // Optional: if you're using Paystack plans
        currency: 'NGN',
        metadata: {
          userId: user.id,
          planId: plan.id,
          email: user.email
        },
        callback: async (response: any) => {
          // Payment successful - update UI feedback
          toast({
            title: "Payment successful!",
            description: `You've successfully subscribed to ${plan.name}. Reference: ${response.reference}`
          });
          
          // Refresh billing data to reflect changes
          await fetchBillingData();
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
    } catch (error: any) {
      toast({
        title: "Payment error",
        description: error.message,
        variant: "destructive"
      });
      setProcessingPayment(null);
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
      case 'completed': return 'default';
      case 'pending': return 'secondary';
      case 'failed': return 'destructive';
      case 'refunded': return 'outline';
      default: return 'outline';
    }
  };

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
        <h1 className="text-3xl font-bold text-foreground mb-2">Billing & Subscription</h1>
        <p className="text-muted-foreground mb-8">
          Manage your subscription plan and payment history
        </p>

        {/* Current Subscription Status */}
        <Card className="bg-gradient-card shadow-card mb-8">
          <CardHeader>
            <CardTitle>Current Plan</CardTitle>
            <CardDescription>
              Your current subscription status and document limits
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold capitalize text-foreground">
                  {userSubscription?.replace('_', ' ')} Plan
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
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
              <div className="flex items-center space-x-2">
                <Badge variant={userSubscription === 'free' ? 'outline' : 'default'}>
                  {userSubscription?.replace('_', ' ')}
                </Badge>
                {userSubscription !== 'free' && (
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/subscription">Manage</Link>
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
                    userSubscription === plan.billing_period ? 'border-primary' : 'border-border'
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
                      disabled={processingPayment === plan.id}
                    >
                      {processingPayment === plan.id ? (
                        <>
                          <RotateCcw className="mr-2 h-4 w-4 animate-spin" />
                          Processing...
                        </>
                      ) : userSubscription === plan.billing_period ? (
                        "Current Plan"
                      ) : (
                        `Upgrade to ${plan.name}`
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
      </div>
    </div>
  );
};

export default Billing;