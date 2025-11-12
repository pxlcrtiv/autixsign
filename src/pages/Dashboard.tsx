import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Upload, Clock, CheckCircle, PenTool, LogOut, Plus, Download, Send, FileSignature, Bell, X, Info, Settings, FileText } from "lucide-react";
import PDFViewer from '../components/PDFViewer';
import { Link } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import Dock, { getDockItemIcon } from '../components/Dock';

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
  previewUrl?: string;
}

const Dashboard = () => {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'documents' | 'requests' | 'activity' | 'settings'>('documents');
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
      setLoading(true);
      // Mock data for demonstration
      const mockProfile: UserProfile = {
        id: user?.id || '',
        full_name: 'John Doe',
        email: user?.email || 'john@example.com',
        company: 'Example Corp',
        subscription_status: 'free',
        subscription_expires_at: null,
        created_at: new Date().toISOString()
      };

      const mockDocuments: Document[] = [
        {
          id: '1',
          title: 'Contract.pdf',
          file_path: '/contract.pdf',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: 'completed',
          created_by: user?.id || ''
        },
        {
          id: '2',
          title: 'Proposal.pdf',
          file_path: '/proposal.pdf',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: 'sent',
          created_by: user?.id || ''
        }
      ];

      const mockRequests = [
        {
          id: '1',
          documentTitle: 'Contract.pdf',
          status: 'completed',
          recipients: [{ name: 'Jane Smith', email: 'jane@example.com', status: 'signed' }],
          created_at: new Date().toISOString()
        }
      ];

      setProfile(mockProfile);
      setDocuments(mockDocuments);
      setSignatureRequests(mockRequests);
      setEditForm({
        full_name: mockProfile.full_name || '',
        company: mockProfile.company || ''
      });
    } catch (error) {
      console.error('Error fetching user data:', error);
      toast({
        title: 'Failed to load data',
        description: 'Please try refreshing the page',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadDocument = async (doc: Document) => {
    try {
      console.log('Downloading document:', doc.title);
      toast({
        title: 'Document downloaded',
        description: `Successfully downloaded ${doc.title}`,
      });
    } catch (error) {
      console.error('Error downloading document:', error);
      toast({
        title: 'Download failed',
        description: 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleEditProfile = async () => {
    try {
      // Mock update profile
      setProfile(prev => prev ? {
        ...prev,
        full_name: editForm.full_name,
        company: editForm.company
      } : null);
      setEditDialogOpen(false);
      toast({
        title: 'Profile updated',
        description: 'Your profile information has been saved',
      });
    } catch (error) {
      console.error('Error updating profile:', error);
      toast({
        title: 'Update failed',
        description: 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  const handleResendRequest = async (requestId: string) => {
    try {
      console.log('Resending request:', requestId);
      toast({
        title: 'Request resent',
        description: 'The signature request has been sent again',
      });
    } catch (error) {
      console.error('Error resending request:', error);
      toast({
        title: 'Failed to resend',
        description: 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleVoidRequest = async (requestId: string) => {
    try {
      console.log('Voiding request:', requestId);
      toast({
        title: 'Request voided',
        description: 'The signature request has been voided',
      });
    } catch (error) {
      console.error('Error voiding request:', error);
      toast({
        title: 'Failed to void',
        description: 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleValidateSignature = async (documentId: string) => {
    try {
      setVerifying(true);
      // Mock validation
      setTimeout(() => {
        setSelectedCertificate({
          id: 'cert-123',
          documentTitle: 'Contract.pdf',
          status: 'active',
          created_at: new Date().toISOString(),
          hash: 'abc123def456ghi789'
        });
        setCertificateModalOpen(true);
        setVerifying(false);
      }, 1000);
    } catch (error) {
      console.error('Error validating signature:', error);
      toast({
        title: 'Validation failed',
        description: 'Please try again later',
        variant: 'destructive',
      });
      setVerifying(false);
    }
  };

  const handleVerifyCertificate = async () => {
    try {
      setVerifying(true);
      // Mock verification
      setTimeout(() => {
        toast({
          title: 'Certificate verified',
          description: 'The document certificate is valid',
        });
        setVerifying(false);
      }, 1000);
    } catch (error) {
      console.error('Error verifying certificate:', error);
      toast({
        title: 'Verification failed',
        description: 'Please try again later',
        variant: 'destructive',
      });
      setVerifying(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-500';
      case 'sent':
        return 'bg-blue-500';
      case 'draft':
        return 'bg-gray-500';
      default:
        return 'bg-gray-500';
    }
  };

  const getSubscriptionProgress = () => {
    if (!profile) return 0;
    const maxDocuments = 
      profile.subscription_status === 'free' ? 2 : 
      profile.subscription_status === 'monthly' ? 100 :
      profile.subscription_status === 'bimonthly' ? 200 : 1500;
    return Math.min((documents.length / maxDocuments) * 100, 100);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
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
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Welcome back, {profile?.full_name || user?.email?.split('@')[0] || 'User'}!
          </h1>
          <p className="text-muted-foreground">
            Manage your documents and signatures from your personal dashboard.
          </p>
        </div>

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
                  return count + (request.recipients || []).filter(r => r.status !== 'signed').length;
                }, 0)}
              </div>
            </CardContent>
          </Card>
        </div>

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
                    {documents.length} / {getSubscriptionProgress() === 0 ? 0 : 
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

        <div className="relative">
          <Dock 
            items={[
              { id: 'documents', label: 'My Documents', icon: getDockItemIcon('documents') },
              { id: 'requests', label: 'Signature Requests', icon: getDockItemIcon('requests') },
              { id: 'activity', label: 'Recent Activity', icon: getDockItemIcon('activity') },
              { id: 'settings', label: 'Settings', icon: getDockItemIcon('settings') },
            ].map(item => ({
              ...item,
              active: activeTab === item.id
            }))}
            onItemClick={(itemId) => setActiveTab(itemId as any)} 
          />

          <div className="mt-6">
            {/* Documents Tab */}
            {activeTab === 'documents' && (
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-foreground">Documents</h2>
                  <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
                    <Link to="/upload">
                      <Plus className="w-4 h-4 mr-2" />
                      New Document
                    </Link>
                  </Button>
                </div>
                
                <div className="space-y-4">
                  {documents.map((doc) => (
                    <Card key={doc.id} className="bg-gradient-card shadow-card">
                      <CardHeader className="pb-2">
                        <div className="flex justify-between items-start">
                          <div>
                            <CardTitle>{doc.title}</CardTitle>
                            <CardDescription>Last updated {new Date(doc.updated_at).toLocaleDateString()}</CardDescription>
                          </div>
                          <Badge variant="outline" className={`${getStatusColor(doc.status)} text-white`}>
                            {doc.status}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-2">
                        <div className="flex justify-end space-x-2">
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => {
                              setSelectedDocument(doc);
                              setPreviewModalOpen(true);
                            }}
                          >
                            Preview
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDownloadDocument(doc)}>
                            <Download className="w-4 h-4 mr-1" />
                            Download
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => handleValidateSignature(doc.id)}
                          >
                            <CheckCircle className="w-4 h-4 mr-1" />
                            Validate
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  
                  {documents.length === 0 && (
                    <Card className="bg-gradient-card shadow-card">
                      <CardContent className="text-center py-12">
                        <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                        <h3 className="text-lg font-medium text-foreground mb-2">No documents yet</h3>
                        <p className="text-muted-foreground mb-4">
                          Upload your first document to get started
                        </p>
                        <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
                          <Link to="/upload">
                            <Upload className="w-4 h-4 mr-2" />
                            Upload Document
                          </Link>
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </div>
            )}

            {/* Requests Tab */}
            {activeTab === 'requests' && (
              <div className="space-y-4">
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
                  {signatureRequests.map((request) => (
                    <Card key={request.id} className="bg-gradient-card shadow-card">
                      <CardHeader className="pb-2">
                        <div className="flex justify-between items-start">
                          <div>
                            <CardTitle>{request.documentTitle}</CardTitle>
                            <CardDescription>Created {new Date(request.created_at).toLocaleDateString()}</CardDescription>
                          </div>
                          <Badge variant="outline" className={request.status === 'completed' ? 'bg-green-500 text-white' : 'bg-blue-500 text-white'}>
                            {request.status}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-2">
                        <div className="space-y-3">
                          <div className="space-y-2">
                            <h4 className="text-sm font-medium text-foreground">Recipients</h4>
                            <div className="space-y-2">
                              {request.recipients.map((recipient: any, index: number) => (
                                <div key={index} className="flex items-center justify-between">
                                  <span className="text-sm text-foreground">{recipient.name} ({recipient.email})</span>
                                  <Badge variant="outline" className={recipient.status === 'signed' ? 'bg-green-500 text-white' : 'bg-gray-500 text-white'}>
                                    {recipient.status}
                                  </Badge>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="flex justify-end space-x-2">
                            {request.status !== 'completed' && (
                              <>
                                <Button variant="outline" size="sm" onClick={() => handleResendRequest(request.id)}>
                                  <Send className="w-4 h-4 mr-1" />
                                  Resend
                                </Button>
                                <Button 
                                  variant="outline" 
                                  size="sm" 
                                  className="text-red-500 hover:text-red-600 hover:bg-red-50"
                                  onClick={() => handleVoidRequest(request.id)}
                                >
                                  <X className="w-4 h-4 mr-1" />
                                  Void
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  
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
              </div>
            )}

            {/* Activity Tab */}
            {activeTab === 'activity' && (
              <div className="space-y-4">
                <Card className="bg-gradient-card shadow-card">
                  <CardHeader>
                    <CardTitle>Recent Activity</CardTitle>
                    <CardDescription>Your document and signature history</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {documents.map((doc) => (
                        <div key={doc.id} className="flex items-start space-x-4">
                          <div className="w-2 h-2 bg-primary rounded-full mt-2"></div>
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
              </div>
            )}

            {/* Settings Tab */}
            {activeTab === 'settings' && (
              <div className="space-y-4">
                <Card className="bg-gradient-card shadow-card">
                  <CardHeader>
                    <CardTitle>Account Settings</CardTitle>
                    <CardDescription>Manage your account preferences and subscription</CardDescription>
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
              </div>
            )}
          </div>
        </div>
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
                readOnly={true} 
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