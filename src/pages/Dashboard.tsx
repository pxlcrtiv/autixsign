import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { FileText, Upload, Clock, CheckCircle, Users, Settings, PenTool, LogOut, Plus, Download, Send, FileSignature, Bell, X, Info } from "lucide-react";
import PDFViewer from '../components/PDFViewer';
import { Link } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";

interface UserProfile {
  id: string;
  full_name: string | null;
  email: string;
  company: string | null;
  subscription_status: string;
  subscription_expires_at: string | null;
  created_at: string;
}

interface Document {
  id: string;
  title: string;
  file_path: string;
  created_at: string;
  updated_at: string;
  status: string;
  created_by: string;
  previewUrl?: string; // For document preview functionality
}

const Dashboard = () => {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'documents' | 'signature-requests' | 'activity' | 'settings'>('documents');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [signatureRequests, setSignatureRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: '',
    company: ''
  });
  const [certificateModalOpen, setCertificateModalOpen] = useState<boolean>(false);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [previewModalOpen, setPreviewModalOpen] = useState<boolean>(false);
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);
  const [confirmationDialogOpen, setConfirmationDialogOpen] = useState(false);
  const [confirmationAction, setConfirmationAction] = useState<(() => void) | null>(null);
  const [confirmationContent, setConfirmationContent] = useState({ title: '', description: '' });

  useEffect(() => {
    if (user) {
      fetchUserData();
    }
  }, [user]);

  const fetchUserData = async () => {
    try {
      // Fetch user profile
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user?.id)
        .single();

      // Fetch user documents
      const { data: documentsData } = await supabase
        .from('documents')
        .select('*')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false });

      // Fetch signature requests
      const { data: requestsData } = await supabase
        .from('signature_requests')
        .select(`
          *,
          documents (
            title,
            file_name
          ),
          signature_recipients (
            id,
            email,
            name,
            status
          )
        `)
        .eq('sender_id', user?.id)
        .order('created_at', { ascending: false });

      setProfile(profileData);
      setDocuments(documentsData || []);
      setSignatureRequests(requestsData || []);
      setEditForm({
        full_name: profileData?.full_name || '',
        company: profileData?.company || ''
      });
    } catch (error) {
      console.error('Error fetching user data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadDocument = async (doc: Document) => {
    try {
      const { data, error } = await supabase.storage
        .from('documents')
        .download(doc.file_path);
      
      if (error) throw error;
      
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.file_name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      toast({
        title: "Download started",
        description: `Downloading ${doc.file_name}`
      });
    } catch (error: any) {
      toast({
        title: "Download failed",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handleEditProfile = async () => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: editForm.full_name,
          company: editForm.company
        })
        .eq('user_id', user?.id);

      if (error) throw error;

      toast({
        title: "Profile updated",
        description: "Your profile has been updated successfully"
      });
      
      setEditDialogOpen(false);
      fetchUserData();
    } catch (error: any) {
      toast({
        title: "Update failed",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handleSignOut = async () => {
    await signOut();
  };

  // Handle resending signature request
  const handleResendRequest = async (requestId: string) => {
    try {
      // Show confirmation dialog
      const confirmed = window.confirm(
        'Are you sure you want to resend this signature request to all pending recipients?'
      );

      if (!confirmed) {
        return;
      }

      // Call the resend-signature-request edge function
      const { data, error } = await supabase.functions.invoke(
        'resend-signature-request',
        {
          body: { requestId }
        }
      );

      if (error) {
        console.error('Error resending signature request:', error);
        toast({
          title: "Resend failed",
          description: error.message || "Failed to resend signature request",
          variant: "destructive"
        });
        return;
      }

      // Show success message
      toast({
        title: "Request resent",
        description: data?.message || "Successfully resent signature request"
      });

      // Refresh the data
      await fetchUserData();
    } catch (error) {
      console.error('Unexpected error:', error);
      toast({
        title: "Error",
        description: "An unexpected error occurred",
        variant: "destructive"
      });
    }
  };

  const handleVoidRequest = async (requestId: string) => {
    if (!confirm("Are you sure you want to void this signature request? This action cannot be undone.")) return;
    
    try {
      const { data, error } = await supabase.functions.invoke("void-signature-request", {
        body: {
          requestId
        }
      });
      
      if (error) throw error;
      
      toast({
        title: "Request voided",
        description: "The signature request has been voided successfully"
      });
      
      // Refresh the data
      fetchUserData();
    } catch (error: any) {
      toast({
        title: "Void failed",
        description: error.message || "Failed to void signature request",
        variant: "destructive"
      });
    }
  };

  // Handle signature validation
  const handleValidateSignature = async (documentId: string) => {
    try {
      // Find the signature for this document
      const { data: signatures, error: signatureError } = await supabase
        .from('signatures')
        .select('id')
        .eq('document_id', documentId);

      if (signatureError || !signatures || signatures.length === 0) {
        toast({
          title: "Validation failed",
          description: "No signatures found for this document",
          variant: "destructive"
        });
        return;
      }

      // Validate the first signature (can be extended to validate all signatures)
      const signatureId = signatures[0].id;
      
      const { data, error } = await supabase.functions.invoke(
        'validate-signature/verify',
        {
          body: { signatureId }
        }
      );

      if (error) throw error;

      if (data.isValid && data.isTimestampValid) {
        toast({
          title: "Signature validated",
          description: `Valid signature by ${data.details.signerName} on ${new Date(data.details.signedAt).toLocaleDateString()}`
        });
      } else {
        toast({
          title: "Signature validation failed",
          description: "The signature could not be verified",
          variant: "destructive"
        });
      }
    } catch (error: any) {
      console.error('Error validating signature:', error);
      toast({
        title: "Validation error",
        description: error.message || "Failed to validate signature",
        variant: "destructive"
      });
    }
  };

  // View legal timestamps for a document
  const handleViewTimestamps = async (documentId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke(
        'legal-timestamp/document-timestamps',
        {
          body: { documentId }
        }
      );

      if (error) throw error;

      if (data.success && data.timestamps && data.timestamps.length > 0) {
        const timestampDetails = data.timestamps.map((ts: any) => 
          `• ${new Date(ts.timestamp).toLocaleString()} (${ts.type}, Status: ${ts.status})`
        ).join('\n');
        
        alert(`Legal Timestamps for Document:\n\n${timestampDetails}`);
      } else {
        toast({
          title: "No timestamps found",
          description: "There are no legal timestamps associated with this document",
          variant: "destructive"
        });
      }
    } catch (error: any) {
      console.error('Error fetching timestamps:', error);
      toast({
        title: "Error fetching timestamps",
        description: error.message || "Failed to retrieve document timestamps",
        variant: "destructive"
      });
    }
  };

  // Handle certificate viewing
  const handleViewCertificate = async (documentId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('generate-certificate/get-certificate', {
        body: { documentId }
      });

      if (error) throw error;

      if (data && data.certificate) {
        setSelectedCertificate(data.certificate);
        setCertificateModalOpen(true);
      } else {
        toast({ title: "No certificate found for this document.", variant: "destructive" });
      }
    } catch (error) {
      console.error('Error fetching certificate:', error);
      toast({ title: "Failed to fetch certificate.", variant: "destructive" });
    }
  };

  // Handle document preview
  const handlePreviewDocument = async (doc: Document) => {
    try {
      setSelectedDocument(doc);
      
      // Generate a signed URL for the document
      const { data: { signedUrl }, error } = await supabase
        .storage
        .from('documents')
        .createSignedUrl(doc.file_path, 60); // 60 seconds expiry

      if (error) {
        console.error('Error generating signed URL:', error);
        toast({ title: "Failed to generate preview.", variant: "destructive" });
        return;
      }

      // Set document URL for preview
      setSelectedDocument({ ...doc, previewUrl: signedUrl });
      setPreviewModalOpen(true);
    } catch (error) {
      console.error('Error preparing document preview:', error);
      toast({ title: "Failed to prepare document preview.", variant: "destructive" });
    }
  };

  const handleVerifyCertificate = async () => {
    if (!selectedCertificate) return;

    try {
      setVerifying(true);
      const { data, error } = await supabase.functions.invoke('generate-certificate/verify-certificate', {
        body: { certificateId: selectedCertificate.id }
      });

      if (error) throw error;

      if (data && data.isValid) {
        toast({ title: "Certificate is valid!", variant: "default" });
      } else {
        toast({ title: "Certificate verification failed.", variant: "destructive" });
      }
    } catch (error) {
      console.error('Error verifying certificate:', error);
      toast({ title: "Failed to verify certificate.", variant: "destructive" });
    } finally {
      setVerifying(false);
    }
  };

  // Verify legal timestamp
  const handleVerifyTimestamp = async (timestampId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke(
        'legal-timestamp/verify',
        {
          body: { timestampId }
        }
      );

      if (error) throw error;

      if (data.success && data.isValid) {
        toast({
          title: "Timestamp verified",
          description: `Timestamp is valid. Created on ${new Date(data.timestamp).toLocaleString()}`
        });
      } else {
        toast({
          title: "Timestamp verification failed",
          description: "The timestamp could not be verified",
          variant: "destructive"
        });
      }
    } catch (error: any) {
      console.error('Error verifying timestamp:', error);
      toast({
        title: "Verification error",
        description: error.message || "Failed to verify timestamp",
        variant: "destructive"
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'default';
      case 'signed': return 'secondary';
      case 'sent': return 'outline';
      case 'draft': return 'secondary';
      default: return 'outline';
    }
  };

  const getSubscriptionProgress = () => {
    const maxDocs = profile?.subscription_status === 'free' ? 2 : 
                   profile?.subscription_status === 'monthly' ? 100 :
                   profile?.subscription_status === 'bimonthly' ? 200 : 1500;
    return (documents.length / maxDocs) * 100;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-gradient-card shadow-card border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link to="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
                <PenTool className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold text-foreground">AutoSign</span>
            </Link>
            <nav className="hidden md:flex space-x-6">
              <Link to="/dashboard" className="text-foreground font-medium">Dashboard</Link>
              <Link to="/upload" className="text-muted-foreground hover:text-foreground transition-smooth">Upload</Link>
              <Link to="/billing" className="text-muted-foreground hover:text-foreground transition-smooth">Billing</Link>
            </nav>
          </div>
          <div className="flex items-center space-x-4">
            <Button variant="outline" onClick={handleSignOut}>
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        {/* Welcome Section */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Welcome back, {profile?.full_name || user?.email?.split('@')[0] || 'User'}!
          </h1>
          <p className="text-muted-foreground">
            Manage your documents and signatures from your personal dashboard.
          </p>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Documents</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{documents.length}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Completed</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {documents.filter(d => d.status === 'completed').length}
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {documents.filter(d => d.status === 'sent' || d.status === 'draft').length}
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Signature Requests</CardTitle>
              <FileSignature className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {signatureRequests.length}
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending Signatures</CardTitle>
              <Bell className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {signatureRequests.reduce((count, request) => {
                  const pendingRecipients = request.signature_recipients?.filter(
                    (recipient: any) => recipient.status !== 'signed'
                  ).length || 0;
                  return count + pendingRecipients;
                }, 0)}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Subscription Status */}
        <Card className="bg-gradient-card shadow-card mb-8">
          <CardHeader>
            <CardTitle>Subscription Status</CardTitle>
            <CardDescription>
              Track your document usage and subscription details
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-foreground">Document Usage</span>
                  <span className="text-sm text-muted-foreground">
                    {documents.length} / {
                      profile?.subscription_status === 'free' ? 2 : 
                      profile?.subscription_status === 'monthly' ? 100 :
                      profile?.subscription_status === 'bimonthly' ? 200 : 1500
                    }
                  </span>
                </div>
                <Progress value={getSubscriptionProgress()} className="h-2" />
              </div>
              {profile?.subscription_status === 'free' && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                  <p className="text-sm text-yellow-800">
                    You're on the free plan with limited documents. 
                    <Link to="/billing" className="text-primary hover:underline ml-1">
                      Upgrade for unlimited access
                    </Link>
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Main Content */}
        {/* Desktop Tabs and Mobile Dock Navigation */}
        <div className="relative">
          {/* Desktop Tabs */}
          <div className="hidden md:block">
            <Tabs defaultValue="documents" className="space-y-4">
              <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 hidden md:grid">
                <TabsTrigger value="documents" className="text-xs sm:text-sm py-1 sm:py-2">My Documents</TabsTrigger>
                <TabsTrigger value="signature-requests" className="text-xs sm:text-sm py-1 sm:py-2">Signature Requests</TabsTrigger>
                <TabsTrigger value="activity" className="text-xs sm:text-sm py-1 sm:py-2">Recent Activity</TabsTrigger>
                <TabsTrigger value="settings" className="text-xs sm:text-sm py-1 sm:py-2">Settings</TabsTrigger>
              </TabsList>
              
              <TabsContent value="documents" className="space-y-4">
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-foreground">Documents</h2>
                  <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
                    <Link to="/upload">
                      <Plus className="w-4 h-4 mr-2" />
                      New Document
                    </Link>
                  </Button>
                </div>
            
            {/* Search and Filter Controls */}
            <div className="flex flex-col md:flex-row gap-4 items-start md:items-center">
              <div className="relative w-full md:w-64">
                <Input
                  type="text"
                  placeholder="Search documents..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
                <div className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8"/>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                </div>
              </div>
              
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full md:w-40">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <div className="space-y-4">
                {documents
                  .filter(doc => {
                    // Apply status filter
                    const statusMatch = statusFilter === 'all' || doc.status === statusFilter;
                    
                    // Apply search filter
                    const searchLower = searchQuery.toLowerCase();
                    const searchMatch = 
                      !searchQuery || 
                      doc.title.toLowerCase().includes(searchLower) ||
                      doc.file_name.toLowerCase().includes(searchLower);
                    
                    return statusMatch && searchMatch;
                  })
                  .map((doc) => (
                <Card key={doc.id} className="bg-gradient-card shadow-card">
                  <CardContent className="flex items-center justify-between p-6">
                    <div className="flex items-center space-x-4">
                      <FileText className="h-8 w-8 text-primary" />
                      <div>
                        <h3 className="font-medium text-foreground">{doc.title}</h3>
                        <p className="text-sm text-muted-foreground">{doc.file_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(doc.created_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-4">
                      <div className="flex items-center space-x-2">
                        <Badge variant={getStatusColor(doc.status)}>
                          {doc.status}
                        </Badge>
                        {doc.status === 'completed' && (
                          <Button 
                            variant="default" 
                            size="sm"
                            onClick={() => handleViewCertificate(doc.id)}
                          >
                            <FileSignature className="w-4 h-4 mr-2" />
                            Certificate
                          </Button>
                        )}
                      </div>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handlePreviewDocument(doc)}
                      >
                        <FileText className="w-4 h-4 mr-2" />
                        Preview
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => handleDownloadDocument(doc)}
                      >
                        <Download className="w-4 h-4 mr-2" />
                        View
                      </Button>
                      {doc.status === 'completed' && (
                        <Button 
                          variant="default" 
                          size="sm"
                          onClick={() => handleViewCertificate(doc.id)}
                        >
                          <FileSignature className="w-4 h-4 mr-2" />
                          View Certificate
                        </Button>
                      )}
                      <Button 
                        size="sm"
                        onClick={() => window.location.href = `/send?documentId=${doc.id}`}
                        className="bg-gradient-primary hover:opacity-90 transition-smooth"
                      >
                        <Send className="w-4 h-4 mr-2" />
                        Send for Signature
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
              
              {(
                documents
                  .filter(doc => {
                    const statusMatch = statusFilter === 'all' || doc.status === statusFilter;
                    const searchLower = searchQuery.toLowerCase();
                    const searchMatch = 
                      !searchQuery || 
                      doc.title.toLowerCase().includes(searchLower) ||
                      doc.file_name.toLowerCase().includes(searchLower);
                    return statusMatch && searchMatch;
                  })
                  .length === 0
              ) && (
                <Card className="bg-gradient-card shadow-card">
                  <CardContent className="text-center py-12">
                    {documents.length === 0 ? (
                      <> 
                        <Upload className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                        <h3 className="text-lg font-medium text-foreground mb-2">No documents yet</h3>
                        <p className="text-muted-foreground mb-4">
                          Upload your first document to get started with digital signatures
                        </p>
                        <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
                          <Link to="/upload">
                            <Plus className="w-4 h-4 mr-2" />
                            Upload Document
                          </Link>
                        </Button>
                      </>
                    ) : (
                      <> 
                        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground mx-auto mb-4">
                          <circle cx="11" cy="11" r="8"/>
                          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                          <line x1="11" y1="8" x2="11" y2="11"/>
                          <line x1="8" y1="11" x2="11" y2="11"/>
                        </svg>
                        <h3 className="text-lg font-medium text-foreground mb-2">No matching documents</h3>
                        <p className="text-muted-foreground mb-4">
                          No documents match your current search and filter criteria.
                        </p>
                        <Button 
                          variant="outline"
                          onClick={() => {
                            setSearchQuery('');
                            setStatusFilter('all');
                          }}
                        >
                          Clear Filters
                        </Button>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>
          
          <TabsContent value="activity" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Recent Activity</CardTitle>
                <CardDescription>
                  Your recent document and signature activities
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {documents.slice(0, 5).map((doc) => (
                    <div key={doc.id} className="flex items-center space-x-4 pb-4 border-b border-border last:border-0">
                      <div className="w-2 h-2 bg-primary rounded-full"></div>
                      <div className="flex-1">
                        <p className="text-sm text-foreground">
                          Document "{doc.title}" was {doc.status}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(doc.updated_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  ))}
                  {documents.length === 0 && (
                    <p className="text-center text-muted-foreground py-4">
                      No recent activity
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
          
          <TabsContent value="signature-requests" className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-foreground">Signature Requests</h2>
              <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
                <Link to="/send">
                  <Plus className="w-4 h-4 mr-2" />
                  New Request
                </Link>
              </Button>
            </div>
            
            <div className="space-y-4">
              {signatureRequests.map((request) => {
                // Calculate overall status
                const allSigned = request.signature_recipients?.every(
                  (recipient: any) => recipient.status === 'signed'
                ) || false;
                const anySigned = request.signature_recipients?.some(
                  (recipient: any) => recipient.status === 'signed'
                ) || false;
                
                let requestStatus = 'pending';
                if (allSigned) requestStatus = 'completed';
                else if (anySigned) requestStatus = 'in_progress';
                
                return (
                  <Card key={request.id} className="bg-gradient-card shadow-card">
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="font-medium text-foreground">
                            {request.documents?.title || 'Untitled Document'}
                          </h3>
                          <p className="text-sm text-muted-foreground">
                            Request sent on {new Date(request.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <Badge variant={getStatusColor(requestStatus)}>
                          {requestStatus.charAt(0).toUpperCase() + requestStatus.slice(1)}
                        </Badge>
                      </div>
                      
                      <div className="space-y-2">
                        <h4 className="text-sm font-medium text-muted-foreground">Recipients:</h4>
                        <div className="flex flex-wrap gap-2">
                          {request.signature_recipients?.map((recipient: any) => (
                            <Badge key={recipient.id} variant={recipient.status === 'signed' ? 'secondary' : 'outline'} className="px-3 py-1">
                              {recipient.name || recipient.email} - {recipient.status}
                            </Badge>
                          ))}
                        </div>
                      </div>
                       
                      {(requestStatus === 'pending' || requestStatus === 'in_progress') && (
                        <div className="mt-4 flex gap-2">
                          <Button 
                            variant="default"
                            size="sm"
                            onClick={() => handleResendRequest(request.id)}
                          >
                            Resend Request
                          </Button>
                          <Button 
                            variant="destructive"
                            size="sm"
                            onClick={() => handleVoidRequest(request.id)}
                          >
                            Void Request
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
              
              {signatureRequests.length === 0 && (
                <Card className="bg-gradient-card shadow-card">
                  <CardContent className="text-center py-12">
                    <FileSignature className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-foreground mb-2">No signature requests yet</h3>
                    <p className="text-muted-foreground mb-4">
                      Send your first document for signature to get started
                    </p>
                    <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
                      <Link to="/send">
                        <Plus className="w-4 h-4 mr-2" />
                        Send Document
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>
          
          <TabsContent value="settings" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Account Settings</CardTitle>
                <CardDescription>
                  Manage your account preferences and subscription
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-foreground">Full Name</label>
                    <p className="text-sm text-muted-foreground mt-1">
                      {profile?.full_name || 'Not set'}
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground">Email</label>
                    <p className="text-sm text-muted-foreground mt-1">{profile?.email}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground">Company</label>
                    <p className="text-sm text-muted-foreground mt-1">
                      {profile?.company || 'Not set'}
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground">Subscription</label>
                    <p className="text-sm text-muted-foreground mt-1 capitalize">
                      {profile?.subscription_status} Plan
                    </p>
                  </div>
                </div>
                <div className="pt-4 border-t border-border">
                  <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
                    <Settings className="w-4 h-4 mr-2" />
                    Edit Profile
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
        
        {/* Mobile Dock Navigation - appears only on mobile */}
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-50 md:hidden">
          <div className="flex justify-around items-center py-2">
            <button 
              onClick={() => {
                setActiveTab('documents');
              }}
              className={`flex flex-col items-center justify-center py-2 w-full ${activeTab === 'documents' ? 'text-primary' : 'text-gray-500'}`}
            >
              <FileText className="w-5 h-5 mb-1" />
              <span className="text-xs">Documents</span>
            </button>
            <button 
              onClick={() => {
                setActiveTab('signature-requests');
              }}
              className={`flex flex-col items-center justify-center py-2 w-full ${activeTab === 'signature-requests' ? 'text-primary' : 'text-gray-500'}`}
            >
              <FileSignature className="w-5 h-5 mb-1" />
              <span className="text-xs">Requests</span>
            </button>
            <button 
              onClick={() => {
                setActiveTab('activity');
              }}
              className={`flex flex-col items-center justify-center py-2 w-full ${activeTab === 'activity' ? 'text-primary' : 'text-gray-500'}`}
            >
              <Bell className="w-5 h-5 mb-1" />
              <span className="text-xs">Activity</span>
            </button>
            <button 
              onClick={() => {
                setActiveTab('settings');
              }}
              className={`flex flex-col items-center justify-center py-2 w-full ${activeTab === 'settings' ? 'text-primary' : 'text-gray-500'}`}
            >
              <Settings className="w-5 h-5 mb-1" />
              <span className="text-xs">Settings</span>
            </button>
          </div>
        </div>
        
        {/* This is a workaround to handle the mobile dock properly */}
        {/* In a complete implementation, we would need to restructure the tabs to work with mobile navigation */}
      </div>

      {/* Edit Profile Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Profile</DialogTitle>
            <DialogDescription>
              Update your profile information
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="full_name">Full Name</Label>
              <Input
                id="full_name"
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                placeholder="Enter your full name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company">Company</Label>
              <Input
                id="company"
                value={editForm.company}
                onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                placeholder="Enter your company name"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleEditProfile}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Certificate Modal */}
      <Dialog open={certificateModalOpen} onOpenChange={setCertificateModalOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Document Certificate</DialogTitle>
            <DialogDescription>
              View detailed information about your document certificate
            </DialogDescription>
          </DialogHeader>
          {selectedCertificate && (
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="bg-primary/10 border border-primary/20 rounded-lg p-6 text-center">
                  <FileSignature className="h-16 w-16 text-primary mx-auto mb-4" />
                  <h3 className="text-xl font-bold text-foreground">Certificate Details</h3>
                </div>
                
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm text-muted-foreground">Certificate ID</Label>
                      <p className="font-medium mt-1 break-all">{selectedCertificate.id}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-muted-foreground">Status</Label>
                      <Badge variant={selectedCertificate.status === 'active' ? 'default' : 'outline'}>
                        {selectedCertificate.status}
                      </Badge>
                    </div>
                  </div>
                  
                  <div>
                    <Label className="text-sm text-muted-foreground">Document</Label>
                    <p className="font-medium mt-1">{selectedCertificate.documentTitle}</p>
                  </div>
                  
                  <div>
                    <Label className="text-sm text-muted-foreground">Generated At</Label>
                    <p className="font-medium mt-1">{new Date(selectedCertificate.created_at).toLocaleString()}</p>
                  </div>
                  
                  <div>
                    <Label className="text-sm text-muted-foreground">Verification Hash</Label>
                    <p className="font-mono text-sm mt-1 break-all bg-muted rounded p-2">{selectedCertificate.hash}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCertificateModalOpen(false)}>
              Close
            </Button>
            <Button onClick={handleVerifyCertificate} disabled={verifying}>
              {verifying ? 'Verifying...' : 'Verify Certificate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Document Preview Modal */}
      <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
        <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">Document Preview</DialogTitle>
            <DialogDescription>
              {selectedDocument?.title || 'Previewing document'}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            {selectedDocument && selectedDocument.previewUrl ? (
              <PDFViewer 
                pdfUrl={selectedDocument.previewUrl} 
                fields={[]} 
                onFieldsChange={() => {}} 
                isEditing={false} 
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-64 text-center">
                <Info className="h-12 w-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium">Loading Document Preview</h3>
                <p className="text-muted-foreground mt-2">
                  Please wait while we prepare your document for preview.
                </p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default Dashboard;