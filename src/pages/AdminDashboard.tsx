import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Users, FileText, Activity, DollarSign, PenTool, LogOut, Search, AlertTriangle, CheckCircle, Clock, Filter, FileSignature } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { getErrorMessage } from '@/lib/errorHandler';
import type { Database } from '@/integrations/supabase/types';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { documentStatusVariant } from "@/lib/statusPresentation";
import type { DocumentStatus } from "@/types";

interface AdminStats {
  totalUsers: number;
  totalDocuments: number;
  activeSubscriptions: number;
  monthlyRevenue: number;
}

interface AuditLog {
  id: string;
  signature_request_id: string | null;
  user_id: string | null;
  action: string;
  details: string;
  created_at: string;
  request_title?: string;
  user_email?: string;
  action_category?: string;
}

interface DocumentCertificate {
  id: string;
  status: string;
  documentTitle: string;
  created_at: string;
  hash: string;
  type: 'standard' | 'enhanced';
  verificationLevel?: 'standard' | 'advanced';
  blockchain_timestamp?: string;
}

type AdminUserProfile = Database['public']['Tables']['profiles']['Row'];
type AdminDocument = Database['public']['Tables']['documents']['Row'] & {
  certificate_type?: string;
  // The schema CHECK constrains documents.status; the generated Row types
  // it as plain string — narrow here so status comparisons are checked.
  status: DocumentStatus;
};

interface AnalyticsChartPoint {
  day: string;
  count?: number;
  created?: number;
  signed?: number;
  completed?: number;
}

interface AnalyticsData {
  users: AnalyticsChartPoint[];
  documents: AnalyticsChartPoint[];
}

const AdminDashboard = () => {
  const { user, signOut, session } = useAuth();
  const { toast } = useToast();
  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    totalDocuments: 0,
    activeSubscriptions: 0,
    monthlyRevenue: 0
  });
  const [users, setUsers] = useState<AdminUserProfile[]>([]);
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logFilter, setLogFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateRange, setDateRange] = useState<string>('7d');
  const [selectedRequestId, setSelectedRequestId] = useState<string>('');
  const [requestIds, setRequestIds] = useState<Array<{ id: string, title: string }>>([]);
  const [certificateModalOpen, setCertificateModalOpen] = useState(false);
  const [selectedCertificate, setSelectedCertificate] = useState<DocumentCertificate | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [selectedUser, setSelectedUser] = useState<AdminUserProfile | null>(null);
  const [newRole, setNewRole] = useState<string>('');
  const [isRoleChangeDialogOpen, setIsRoleChangeDialogOpen] = useState(false);
  const [newSubStatus, setNewSubStatus] = useState<string>('');
  const [isSubChangeDialogOpen, setIsSubChangeDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('users');
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(null);

  useEffect(() => {
    fetchAdminData();
  }, []);

  const handleSubscriptionChange = async () => {
    if (!selectedUser || !newSubStatus) return;

    try {
      const { error } = await supabase.functions.invoke('update-subscription-status', {
        body: { userId: selectedUser.id, newStatus: newSubStatus },
      });

      if (error) throw error;

      toast({
        title: 'Subscription Updated',
        description: `${selectedUser.email}'s subscription has been changed to ${newSubStatus}`,
      });

      // Update local state
      setUsers(users.map(u => u.id === selectedUser.id ? { ...u, subscription_status: newSubStatus } : u));
    } catch (error) {
      toast({
        title: 'Error updating subscription',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setIsSubChangeDialogOpen(false);
      setSelectedUser(null);
      setNewSubStatus('');
    }
  };

  useEffect(() => {
    if (activeTab === 'analytics' && !analyticsData) {
      fetchAnalyticsData();
    }
  }, [activeTab]);

  const fetchAnalyticsData = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('get-analytics-data');
      if (error) throw error;
      setAnalyticsData(data);
    } catch (error) {
      toast({
        title: 'Failed to load analytics data',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const handleRoleChange = async () => {
    if (!selectedUser || !newRole) return;

    try {
      const { error } = await supabase.functions.invoke('update-user-role', {
        body: { userId: selectedUser.id, newRole },
      });

      if (error) throw error;

      toast({
        title: 'User Role Updated',
        description: `${selectedUser.email}'s role has been changed to ${newRole}`,
      });

      // Update local state
      setUsers(users.map(u => u.id === selectedUser.id ? { ...u, role: newRole } : u));
    } catch (error) {
      toast({
        title: 'Error updating role',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setIsRoleChangeDialogOpen(false);
      setSelectedUser(null);
      setNewRole('');
    }
  };


  const fetchAdminData = async () => {
    try {
      // Fetch users
      const { data: usersData } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      // Fetch documents
      const { data: documentsData } = await supabase
        .from('documents')
        .select('*')
        .order('created_at', { ascending: false });

      // For each document, get certificate type if it exists
      const documentsWithCertType = await Promise.all(
        (documentsData || []).map(async (doc) => {
          if (doc.status === 'completed') {
            try {
              const { data } = await supabase.functions.invoke(
                'generate-certificate/get-certificate',
                {
                  body: { documentId: doc.id }
                }
              );
              
              if (data && data.success && data.certificate && data.certificate.type) {
                return { ...doc, certificate_type: data.certificate.type };
              }
            } catch (error) {
              console.error('Error fetching certificate info:', error);
            }
          }
          return doc;
        })
      );

      setUsers(usersData || []);
      setDocuments(documentsWithCertType as AdminDocument[]);

      // Calculate stats
      const activeSubscriptions = usersData?.filter(u => u.subscription_status !== 'free').length || 0;
      const monthlyRevenue = activeSubscriptions * 40; // Simplified calculation

      setStats({
        totalUsers: usersData?.length || 0,
        totalDocuments: documentsWithCertType.length,
        activeSubscriptions,
        monthlyRevenue
      });

      // Get signature request IDs for filtering
      const { data: requestsData } = await supabase
        .from('signature_requests')
        .select('id, title');
      
      if (requestsData) {
        setRequestIds(requestsData.map(req => ({ 
          id: req.id, 
          title: req.title || `Request ${req.id.substring(0, 8)}` 
        })));
      }
    } catch (error) {
      console.error('Error fetching admin data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch audit logs
  const fetchAuditLogs = async () => {
    setLoadingLogs(true);
    try {
      const endpoint = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/get-audit-logs`;
      
      const queryParams = new URLSearchParams();
      if (logFilter !== 'all') queryParams.append('filter', logFilter);
      if (searchQuery) queryParams.append('search', searchQuery);
      if (dateRange) queryParams.append('dateRange', dateRange);
      if (selectedRequestId) queryParams.append('requestId', selectedRequestId);
      
      const response = await fetch(`${endpoint}?${queryParams.toString()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setAuditLogs(data.logs || []);
    } catch (error) {
      console.error('Error fetching audit logs:', error);
      toast({
        title: 'Failed to load audit logs',
        description: 'Please try again later.',
        variant: 'destructive'
      });
    } finally {
      setLoadingLogs(false);
    }
  };

  // Fetch logs when filters change
  useEffect(() => {
    if (!loading) {
      fetchAuditLogs();
    }
  }, [logFilter, searchQuery, dateRange, selectedRequestId, loading]);

  // Reset filters
  const resetFilters = () => {
    setLogFilter('all');
    setSearchQuery('');
    setDateRange('7d');
    setSelectedRequestId('');
  };

  // View document certificate
  const handleViewCertificate = async (documentId: string) => {
    try {
      // First check if certificate exists
      const { data, error } = await supabase.functions.invoke(
        'generate-certificate/get-certificate',
        {
          body: { documentId }
        }
      );

      if (error) throw error;

      if (data.success && data.certificate) {
        // Type assertion to ensure TypeScript knows this is a DocumentCertificate
        setSelectedCertificate(data.certificate as DocumentCertificate);
        setCertificateModalOpen(true);
      } else {
        toast({
          title: "Certificate not found",
          description: "There is no certificate associated with this document",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Error fetching certificate:', error);
      toast({
        title: "Error fetching certificate",
        description: getErrorMessage(error) || "Failed to retrieve document certificate",
        variant: "destructive"
      });
    }
  };

  // Verify certificate
  const handleVerifyCertificate = async () => {
    if (!selectedCertificate) return;

    try {
      setVerifying(true);
      
      // For enhanced certificates, we can pass additional verification options
      const body = {
        certificateId: selectedCertificate.id,
        verificationOptions: selectedCertificate.type === 'enhanced' 
          ? { detailed: true, checkTimestamp: true } 
          : undefined
      };
      
      const { data, error } = await supabase.functions.invoke(
        'generate-certificate/verify-certificate',
        {
          body
        }
      );

      if (error) throw error;

      if (data.success && data.isValid) {
        // For enhanced certificates, show verification level in the toast
        const cert = selectedCertificate as DocumentCertificate;
        const message = cert.type === 'enhanced' && data.verificationLevel 
          ? `Certificate is valid (${data.verificationLevel} verification)` 
          : 'The certificate has been successfully verified and is valid';
          
        toast({
          title: "Certificate verified",
          description: message,
          variant: "default"
        });
        
        // Update the selected certificate with the latest verification info
        setSelectedCertificate(prev => 
          prev ? { ...prev, verificationLevel: data.verificationLevel } : prev
        );
      } else {
        toast({
          title: "Certificate verification failed",
          description: "The certificate could not be verified",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Error verifying certificate:', error);
      toast({
        title: "Error verifying certificate",
        description: getErrorMessage(error) || "Failed to verify certificate",
        variant: "destructive"
      });
    } finally {
      setVerifying(false);
    }
  };

  // Format date for display
  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(date);
  };

  // Get action icon
  const getActionIcon = (action: string) => {
    switch (action.toLowerCase()) {
      case 'created':
      case 'sent':
      case 'completed':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'voided':
      case 'failed':
        return <AlertTriangle className="w-4 h-4 text-red-500" />;
      case 'reminded':
      case 'viewed':
        return <Clock className="w-4 h-4 text-amber-500" />;
      default:
        return <Activity className="w-4 h-4 text-blue-500" />;
    }
  };

  const handleSignOut = async () => {
    await signOut();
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
              <span className="text-xl font-bold text-foreground">AutoSign Admin</span>
            </Link>
            <nav className="hidden md:flex space-x-6">
              <Link to="/admin" className="text-foreground font-medium">Admin</Link>
              <Link to="/dashboard" className="text-muted-foreground hover:text-foreground transition-smooth">Dashboard</Link>
              <Link to="/billing" className="text-muted-foreground hover:text-foreground transition-smooth">Billing</Link>
            </nav>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm text-muted-foreground">Welcome, {user?.email}</span>
            <Button variant="outline" onClick={handleSignOut}>
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        {/* Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{stats.totalUsers}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Documents</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{stats.totalDocuments}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Active Subscriptions</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{stats.activeSubscriptions}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Monthly Revenue</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">${stats.monthlyRevenue}</div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs for different admin views */}
        <Tabs defaultValue="users" value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="audit-trail">Audit Trail</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>
          
          <TabsContent value="users" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>User Management</CardTitle>
                <CardDescription>
                  Manage user accounts and subscriptions
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {users.map((user) => (
                    <div
                      key={user.id}
                      className="flex items-center justify-between p-4 border border-border rounded-lg"
                    >
                      <div>
                        <div className="font-medium text-foreground">{user.full_name || 'No name'}</div>
                        <div className="text-sm text-muted-foreground">{user.email}</div>
                        <div className="text-xs text-muted-foreground">
                          Joined {new Date(user.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center space-x-4">
                        <Select
                          value={user.role}
                          onValueChange={(value) => {
                            setSelectedUser(user);
                            setNewRole(value);
                            setIsRoleChangeDialogOpen(true);
                          }}
                        >
                          <SelectTrigger className="w-[100px]">
                            <SelectValue placeholder="Role" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="user">User</SelectItem>
                            <SelectItem value="admin">Admin</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select
                          value={user.subscription_status as string}
                          onValueChange={(value) => {
                            setSelectedUser(user);
                            setNewSubStatus(value);
                            setIsSubChangeDialogOpen(true);
                          }}
                        >
                          <SelectTrigger className="w-[120px]">
                            <SelectValue placeholder="Subscription" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="free">Free</SelectItem>
                            <SelectItem value="premium">Premium</SelectItem>
                            <SelectItem value="enterprise">Enterprise</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ))}
                  {users.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      No users found
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
          
          <TabsContent value="documents" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Document Management</CardTitle>
                <CardDescription>
                  View and manage all documents in the system
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-4 border border-border rounded-lg"
                    >
                      <div>
                        <div className="font-medium text-foreground">{doc.title}</div>
                        <div className="text-sm text-muted-foreground">{doc.file_name}</div>
                        <div className="text-xs text-muted-foreground">
                          Created {new Date(doc.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Badge variant={documentStatusVariant(doc.status)}>
                          {doc.status}
                        </Badge>
                        {doc.status === 'completed' && (
                          <div className="flex items-center space-x-2">
                            {doc.certificate_type === 'enhanced' && (
                              <Badge variant="destructive" className="animate-pulse">
                                Enhanced
                              </Badge>
                            )}
                            <Button 
                              variant="default" 
                              size="sm"
                              onClick={() => handleViewCertificate(doc.id)}
                            >
                              <FileSignature className="w-4 h-4 mr-2" />
                              Certificate
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {documents.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      No documents found
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
          
          <TabsContent value="analytics" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Analytics & Reports</CardTitle>
                <CardDescription>
                  System analytics and performance metrics
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {!analyticsData ? (
                  <div className="flex items-center justify-center h-64">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <div>
                      <h4 className="font-medium text-foreground mb-4">User Growth</h4>
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={analyticsData.users}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="day" />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="count" stroke="#8884d8" name="New Users" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <h4 className="font-medium text-foreground mb-4">Document Stats</h4>
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={analyticsData.documents}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="day" />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="created" stroke="#82ca9d" name="Created" />
                          <Line type="monotone" dataKey="signed" stroke="#ffc658" name="Signed" />
                          <Line type="monotone" dataKey="completed" stroke="#ff8042" name="Completed" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
          
          <TabsContent value="audit-trail" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Audit Trail Viewer</CardTitle>
                <CardDescription>
                  System-wide activity log and security monitoring
                </CardDescription>
              </CardHeader>
              <CardContent>
                {/* Filters */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Filter by Action</label>
                    <Select value={logFilter} onValueChange={setLogFilter}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select action type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Actions</SelectItem>
                        <SelectItem value="document">Document Actions</SelectItem>
                        <SelectItem value="signature">Signature Actions</SelectItem>
                        <SelectItem value="system">System Actions</SelectItem>
                        <SelectItem value="user">User Actions</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Date Range</label>
                    <Select value={dateRange} onValueChange={setDateRange}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select date range" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="24h">Last 24 hours</SelectItem>
                        <SelectItem value="7d">Last 7 days</SelectItem>
                        <SelectItem value="30d">Last 30 days</SelectItem>
                        <SelectItem value="90d">Last 90 days</SelectItem>
                        <SelectItem value="all">All time</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Request ID</label>
                    <Select value={selectedRequestId} onValueChange={setSelectedRequestId}>
                      <SelectTrigger>
                        <SelectValue placeholder="All requests" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">All requests</SelectItem>
                        {requestIds.map(req => (
                          <SelectItem key={req.id} value={req.id}>
                            {req.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Search</label>
                    <div className="flex">
                      <input
                        type="text"
                        placeholder="Search logs..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="flex-1 border border-border rounded-l-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <Button 
                        variant="default" 
                        className="rounded-l-none"
                        onClick={fetchAuditLogs}
                      >
                        <Search className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
                
                <div className="flex justify-between mb-4">
                  <Button variant="outline" onClick={resetFilters}>
                    <Filter className="w-4 h-4 mr-2" />
                    Reset Filters
                  </Button>
                  <div className="text-sm text-muted-foreground">
                    Showing {auditLogs.length} logs
                  </div>
                </div>
                
                {/* Audit Logs Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Time</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Action</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">User</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Document</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingLogs ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
                            <p className="mt-2 text-sm text-muted-foreground">Loading logs...</p>
                          </td>
                        </tr>
                      ) : auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            No audit logs found
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id} className="border-b border-border hover:bg-background/50">
                            <td className="py-3 px-4 text-sm text-muted-foreground">
                              {formatDate(log.created_at)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center space-x-2">
                                {getActionIcon(log.action)}
                                <span className="text-sm font-medium text-foreground capitalize">
                                  {log.action}
                                </span>
                                {log.action_category && (
                                  <Badge variant="outline" className="text-xs">
                                    {log.action_category}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-sm text-foreground">
                              {log.user_email || 'System'}
                            </td>
                            <td className="py-3 px-4 text-sm text-foreground">
                              {log.request_title || 
                               (log.signature_request_id ? `Request ${log.signature_request_id.substring(0, 8)}` : 'N/A')}
                            </td>
                            <td className="py-3 px-4 text-sm text-muted-foreground max-w-xs truncate">
                              {log.details}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <Dialog open={isSubChangeDialogOpen} onOpenChange={setIsSubChangeDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Subscription Change</DialogTitle>
              <DialogDescription>
                Are you sure you want to change the subscription for <strong>{selectedUser?.email}</strong> to <strong>{newSubStatus}</strong>?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsSubChangeDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSubscriptionChange}>Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Role Change Confirmation Modal */}
        <Dialog open={isRoleChangeDialogOpen} onOpenChange={setIsRoleChangeDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Role Change</DialogTitle>
              <DialogDescription>
                Are you sure you want to change the role for <strong>{selectedUser?.email}</strong> to <strong>{newRole}</strong>?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsRoleChangeDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleRoleChange}>Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Certificate Modal */}
        <Dialog open={certificateModalOpen} onOpenChange={setCertificateModalOpen}>
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Document Certificate</DialogTitle>
              <DialogDescription>
                View detailed information about the document certificate
              </DialogDescription>
            </DialogHeader>
            {selectedCertificate && (
              <div className="space-y-6">
                <div className="space-y-4">
                  <div className={`border rounded-lg p-6 text-center ${selectedCertificate.type === 'enhanced' ? 'bg-gradient-to-br from-primary/20 to-destructive/20 border-destructive/30' : 'bg-primary/10 border-primary/20'}`}>
                    <FileSignature className={`h-16 w-16 mx-auto mb-4 ${selectedCertificate.type === 'enhanced' ? 'text-destructive animate-pulse' : 'text-primary'}`} />
                    <h3 className="text-xl font-bold text-foreground">Certificate Details</h3>
                    {selectedCertificate.type === 'enhanced' && (
                      <div className="mt-2">
                        <Badge variant="destructive" className="animate-pulse">
                          Enhanced Security Certificate
                        </Badge>
                      </div>
                    )}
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
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <Label className="text-sm text-muted-foreground">Certificate Type</Label>
                        <Badge variant={selectedCertificate.type === 'enhanced' ? 'destructive' : 'secondary'}>
                          {selectedCertificate.type === 'enhanced' ? 'Enhanced' : 'Standard'}
                        </Badge>
                      </div>
                      <div>
                        <Label className="text-sm text-muted-foreground">Verification Level</Label>
                        <Badge variant="outline">
                          {selectedCertificate.verificationLevel || 'Standard'}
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
                    
                    {selectedCertificate.type === 'enhanced' && (
                      <div className="space-y-3">
                        <div>
                          <Label className="text-sm text-muted-foreground">Blockchain Timestamp</Label>
                          <p className="font-medium mt-1">{selectedCertificate.blockchain_timestamp ? new Date(selectedCertificate.blockchain_timestamp).toLocaleString() : 'Not available'}</p>
                        </div>
                        
                        <div>
                          <Label className="text-sm text-muted-foreground">Enhanced Security Features</Label>
                          <div className="flex flex-wrap gap-2 mt-1">
                            <Badge variant="outline">Multi-layer Hash</Badge>
                            <Badge variant="outline">Timestamp Validation</Badge>
                            <Badge variant="outline">Digital Signature</Badge>
                            {selectedCertificate.verificationLevel === 'advanced' && (
                              <Badge variant="outline">Chain of Custody</Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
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
      </div>
    </div>
  );
};

export default AdminDashboard;