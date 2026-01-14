import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  Shield, 
  Clock, 
  Users, 
  FileText, 
  Smartphone, 
  Globe, 
  Lock, 
  CheckCircle,
  Zap,
  Award,
  HeadphonesIcon,
  BarChart3
} from "lucide-react";

const Features = () => {
  const features = [
    {
      icon: Shield,
      title: "Bank-Level Security",
      description: "Your documents are protected with 256-bit SSL encryption, ensuring maximum security and compliance with international standards.",
      highlight: "SOC 2 Type II Certified"
    },
    {
      icon: Clock,
      title: "Lightning Fast",
      description: "Complete signature workflows in seconds, not hours. Our optimized platform ensures smooth document processing.",
      highlight: "3x Faster Than Competitors"
    },
    {
      icon: Users,
      title: "Multi-Party Signing",
      description: "Seamlessly coordinate signatures from multiple parties with automated reminders and real-time status tracking.",
      highlight: "Unlimited Signers"
    },
    {
      icon: FileText,
      title: "Legally Binding",
      description: "All signatures meet legal requirements with comprehensive audit trails and compliance with eSignature laws worldwide.",
      highlight: "Court-Admissible Evidence"
    },
    {
      icon: Smartphone,
      title: "Mobile Optimized",
      description: "Sign documents anywhere, anytime. Our responsive design works perfectly on all devices and screen sizes.",
      highlight: "iOS & Android Apps"
    },
    {
      icon: Globe,
      title: "Global Compliance",
      description: "Compliant with ESIGN Act, UETA, eIDAS, and other international regulations for worldwide document acceptance.",
      highlight: "180+ Countries Supported"
    },
    {
      icon: Lock,
      title: "Advanced Authentication",
      description: "Multi-factor authentication, biometric verification, and identity validation ensure only authorized parties can sign.",
      highlight: "Biometric Security"
    },
    {
      icon: CheckCircle,
      title: "Smart Templates",
      description: "Create reusable templates with intelligent field mapping to streamline repetitive document workflows.",
      highlight: "AI-Powered Fields"
    },
    {
      icon: Zap,
      title: "API Integration",
      description: "Integrate seamlessly with your existing workflow using our comprehensive REST API and webhook system.",
      highlight: "Developer-Friendly"
    },
    {
      icon: Award,
      title: "Audit Trail",
      description: "Complete document history with timestamps, IP addresses, and authentication methods for full transparency.",
      highlight: "Forensic-Level Detail"
    },
    {
      icon: HeadphonesIcon,
      title: "24/7 Support",
      description: "Expert customer support available around the clock to help you with any questions or technical issues.",
      highlight: "Live Chat Available"
    },
    {
      icon: BarChart3,
      title: "Analytics Dashboard",
      description: "Track document performance, signing rates, and workflow efficiency with detailed analytics and reporting.",
      highlight: "Real-Time Insights"
    }
  ];

  return (
    <section id="features" className="py-20 bg-gradient-subtle">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-foreground mb-6">
            Powerful Features for
            <span className="bg-gradient-primary bg-clip-text text-transparent"> Modern Business</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
            Everything you need to digitize your document workflow, from simple signatures to complex multi-party agreements.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <Card key={index} className="bg-gradient-card shadow-card hover:shadow-elegant transition-smooth border-border/50">
              <CardHeader>
                <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                  <feature.icon className="w-6 h-6 text-primary" />
                </div>
                <CardTitle className="text-xl text-foreground">{feature.title}</CardTitle>
                <div className="inline-block bg-primary/10 text-primary text-xs px-2 py-1 rounded-full">
                  {feature.highlight}
                </div>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-muted-foreground leading-relaxed">
                  {feature.description}
                </CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="text-center mt-16">
          <div className="bg-gradient-card rounded-2xl p-8 shadow-card max-w-4xl mx-auto">
            <h3 className="text-2xl font-bold text-foreground mb-4">
              Trusted by 50,000+ Businesses Worldwide
            </h3>
            <p className="text-muted-foreground mb-6">
              From startups to Fortune 500 companies, professionals trust AutoSign for their most important documents.
            </p>
            <div className="flex flex-wrap justify-center items-center gap-8 opacity-60">
              <div className="text-2xl font-bold text-muted-foreground">Microsoft</div>
              <div className="text-2xl font-bold text-muted-foreground">Google</div>
              <div className="text-2xl font-bold text-muted-foreground">Amazon</div>
              <div className="text-2xl font-bold text-muted-foreground">Apple</div>
              <div className="text-2xl font-bold text-muted-foreground">Meta</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Features;