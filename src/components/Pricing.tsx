import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, Star, Zap } from "lucide-react";
import { Link } from "react-router-dom";

const Pricing = () => {
  const plans = [
    {
      name: "Monthly",
      price: "$60",
      period: "per month",
      description: "Perfect for individuals and small teams getting started",
      features: [
        "Up to 100 documents per month",
        "Unlimited signatures",
        "Basic templates",
        "Email support",
        "Mobile app access",
        "Standard security",
        "Audit trail",
        "API access"
      ],
      popular: false,
      savings: null
    },
    {
      name: "Quarterly",
      price: "$100",
      period: "for 3 months",
      description: "Great value for short-term projects",
      features: [
        "Up to 300 documents total",
        "Unlimited signatures",
        "Advanced templates",
        "Priority email support",
        "Mobile app access",
        "Enhanced security",
        "Detailed audit trail",
        "API access",
        "Bulk operations"
      ],
      popular: true,
      savings: "Save $80"
    },
    {
      name: "Annual",
      price: "$160",
      period: "per year",
      description: "Best value for growing businesses",
      features: [
        "Up to 1,500 documents per year",
        "Unlimited signatures",
        "Premium templates",
        "Phone & email support",
        "Mobile app access",
        "Enterprise security",
        "Advanced audit trail",
        "Full API access",
        "Bulk operations",
        "Custom branding",
        "Advanced analytics",
        "Priority processing"
      ],
      popular: false,
      savings: "Save $560"
    }
  ];

  return (
    <section id="pricing" className="py-20 bg-background">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-foreground mb-6">
            Simple, Transparent
            <span className="bg-gradient-primary bg-clip-text text-transparent"> Pricing</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
            Choose the plan that fits your needs. All plans include our core features with no hidden fees.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
          {plans.map((plan, index) => (
            <Card 
              key={index} 
              className={`relative bg-gradient-card shadow-card hover:shadow-elegant transition-smooth ${
                plan.popular ? 'ring-2 ring-primary/20 scale-105' : ''
              }`}
            >
              {plan.popular && (
                <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                  <div className="bg-gradient-primary text-white px-4 py-2 rounded-full text-sm font-medium flex items-center space-x-1">
                    <Star className="w-4 h-4" />
                    <span>Most Popular</span>
                  </div>
                </div>
              )}
              
              <CardHeader className="text-center pb-6">
                <CardTitle className="text-2xl font-bold text-foreground">{plan.name}</CardTitle>
                <div className="mt-4">
                  <span className="text-4xl font-bold text-foreground">{plan.price}</span>
                  <span className="text-muted-foreground ml-2">{plan.period}</span>
                </div>
                {plan.savings && (
                  <div className="inline-block bg-primary/10 text-primary text-sm px-3 py-1 rounded-full mt-2">
                    {plan.savings}
                  </div>
                )}
                <CardDescription className="mt-4 text-muted-foreground">
                  {plan.description}
                </CardDescription>
              </CardHeader>
              
              <CardContent>
                <ul className="space-y-3 mb-8">
                  {plan.features.map((feature, featureIndex) => (
                    <li key={featureIndex} className="flex items-center space-x-3">
                      <Check className="w-5 h-5 text-primary flex-shrink-0" />
                      <span className="text-muted-foreground">{feature}</span>
                    </li>
                  ))}
                </ul>
                
                <Link to="/auth?tab=signup">
                  <Button 
                    className={`w-full ${plan.popular ? 'bg-gradient-primary hover:opacity-90 shadow-glow' : 'bg-gradient-card hover:bg-primary/10 border border-primary/20'} transition-smooth`}
                    variant={plan.popular ? "default" : "outline"}
                  >
                    {plan.popular && <Zap className="w-4 h-4 mr-2" />}
                    Get Started
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="text-center mt-16">
          <div className="bg-gradient-card rounded-2xl p-8 shadow-card max-w-4xl mx-auto">
            <h3 className="text-2xl font-bold text-foreground mb-4">
              Need a Custom Solution?
            </h3>
            <p className="text-muted-foreground mb-6">
              For enterprises with high-volume needs or specific requirements, we offer custom pricing and dedicated support.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button 
                variant="outline" 
                className="px-8 py-3 border-primary/20 hover:bg-primary/10 transition-smooth"
              >
                Contact Sales
              </Button>
              <Button 
                className="bg-gradient-primary hover:opacity-90 transition-smooth shadow-elegant px-8 py-3"
              >
                Start Free Trial
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-16 text-center">
          <p className="text-muted-foreground text-sm">
            All plans include a 14-day free trial • No setup fees • Cancel anytime
          </p>
        </div>
      </div>
    </section>
  );
};

export default Pricing;