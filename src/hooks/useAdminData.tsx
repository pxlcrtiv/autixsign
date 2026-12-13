import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { getErrorMessage } from '@/lib/errorHandler';
import { interpretCompletedDocumentResponse } from '@/lib/completedDocument';
import {
  fetchDocumentCertificate,
  fetchCertificateTypesForDocuments,
  type DocumentCertificate,
  type CertificateSource,
  type CertificateTypesSource,
} from '@/lib/certificates';
import type { Database } from '@/integrations/supabase/types';
import type { DocumentStatus } from "@/types";
import {  } from 'lucide-react';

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

export const useAdminData = () => {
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
  // Radix Select forbids empty-string item values (an empty value crashed
  // the Audit Trail tab at render — pre-existing bug found in ticket #25).
  const [selectedRequestId, setSelectedRequestId] = useState<string>('all');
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

      // Certificate flavours for completed docs in ONE RLS query — the old
      // code invoked 'generate-certificate/get-certificate' per document, a
      // route that never existed (ticket #50).
      const completedIds = (documentsData ?? [])
        .filter((doc) => doc.status === 'completed')
        .map((doc) => doc.id);
      const certTypes = await fetchCertificateTypesForDocuments(
        supabase as unknown as CertificateTypesSource,
        completedIds
      );
      const documentsWithCertType = (documentsData || []).map((doc) => ({
        ...doc,
        ...(certTypes[doc.id] ? { certificate_type: certTypes[doc.id] } : {}),
      }));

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
      if (selectedRequestId && selectedRequestId !== 'all') {
        queryParams.append('requestId', selectedRequestId);
      }
      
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
    // Restore the Select's default item ('all'), not the old empty sentinel
    // — behaviour-identical request (both falsy), correct control state.
    setSelectedRequestId('all');
  };

  // View document certificate
  const handleViewCertificate = async (documentId: string) => {
    try {
      // Direct RLS read (ticket #50): the certificates table already lets
      // senders, recipients and admins read their rows — the old edge route
      // ('generate-certificate/get-certificate') never existed.
      // Boundary cast: supabase's deeply-generic builder vs the minimal
      // structural seam (which the unit tests fake) — one documented hop.
      const certificate = await fetchDocumentCertificate(
        supabase as unknown as CertificateSource,
        documentId
      );

      if (certificate) {
        setSelectedCertificate(certificate);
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
      
      // The gate-exempt 'verify' route exists and is public by design
      // (verification codes are checkable); it already branches to enhanced
      // verification internally when certificate.type says so (ticket #50).
      const { data, error } = await supabase.functions.invoke(
        'generate-certificate/verify',
        {
          body: { certificateId: selectedCertificate.id },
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

  // Ticket #41: generate (or regenerate) the audit-trail PDF for a request
  // and hand back its URL for the tab to open.
  // Issue #46 item 4: admin-triggered re-assembly. process-pdf is
  // idempotent — it assembles when completed_document_path is missing and
  // returns the stored URL when present, so the action doubles as "fetch".
  const handleRebuildCompletedDocument = async (doc: AdminDocument) => {
    try {
      const { data, error } = await supabase.functions.invoke('completed-document', {
        body: { documentId: doc.id, action: 'rebuild' },
      });
      const outcome = interpretCompletedDocumentResponse(data, error);
      if (outcome.kind === 'download') {
        const link = document.createElement('a');
        link.href = outcome.url;
        link.download = `${doc.title}-signed.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast({
          title: 'Completed document rebuilt',
          description: `The signed PDF for ${doc.title} is ready and downloaded.`,
        });
        return;
      }
      if (outcome.kind === 'not-ready') {
        toast({
          title: 'Nothing to rebuild',
          description: 'This document has no completed request to assemble.',
        });
        return;
      }
      throw new Error(outcome.message);
    } catch (rebuildError) {
      console.error('Error rebuilding completed document:', rebuildError);
      toast({
        title: 'Rebuild failed',
        description: getErrorMessage(rebuildError),
        variant: 'destructive',
      });
    }
  };

  const handleGenerateAuditTrail = async (requestId: string): Promise<string | null> => {
    try {
      const { data, error } = await supabase.functions.invoke('generate-audit-trail', {
        body: { signatureRequestId: requestId },
      });
      if (error) throw new Error(error.message);
      const url = (data as { auditTrailUrl?: string } | null)?.auditTrailUrl;
      if (!url) throw new Error('No audit trail URL returned');
      return url;
    } catch (generateError) {
      console.error('Failed to generate audit trail:', generateError);
      toast({
        title: 'Audit trail export failed',
        description: getErrorMessage(generateError),
      });
      return null;
    }
  };

  const handleSignOut = async () => {
    await signOut();
  };

  return {
    user,
    stats,
    users,
    documents,
    auditLogs,
    loading,
    loadingLogs,
    logFilter,
    setLogFilter,
    searchQuery,
    setSearchQuery,
    dateRange,
    setDateRange,
    selectedRequestId,
    setSelectedRequestId,
    requestIds,
    certificateModalOpen,
    setCertificateModalOpen,
    selectedCertificate,
    verifying,
    selectedUser,
    setSelectedUser,
    newRole,
    setNewRole,
    isRoleChangeDialogOpen,
    setIsRoleChangeDialogOpen,
    newSubStatus,
    setNewSubStatus,
    isSubChangeDialogOpen,
    setIsSubChangeDialogOpen,
    activeTab,
    setActiveTab,
    analyticsData,
    handleSubscriptionChange,
    handleRoleChange,
    fetchAdminData,
    fetchAnalyticsData,
    fetchAuditLogs,
    resetFilters,
    handleGenerateAuditTrail,
    handleViewCertificate,
    handleVerifyCertificate,
    handleRebuildCompletedDocument,
    formatDate,
    handleSignOut,
  };
};

export type AdminDashboardController = ReturnType<typeof useAdminData>;
