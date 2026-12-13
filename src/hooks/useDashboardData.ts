import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/pages/supabase';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from "@/hooks/use-toast";
import { documentLimitFor } from "@/lib/planLimits";
import { interpretCompletedDocumentResponse } from '@/lib/completedDocument';
import type { Document } from "@/types";
import type { Database } from '@/integrations/supabase/types';

export type DashboardTab = 'documents' | 'requests' | 'activity' | 'settings';

// One source of truth: the generated profiles row (the hand-rolled copy
// duplicated the table's shape — standards review of ticket #25).
type UserProfile = Database['public']['Tables']['profiles']['Row'];

interface SignatureRecipient {
  name: string;
  email: string;
  status: string;
}

interface SignatureRequest {
  id: string;
  documentTitle: string;
  status: string;
  recipients: SignatureRecipient[];
  created_at: string;
}

interface Certificate {
  id: string;
  documentTitle: string;
  status: string;
  created_at: string;
  hash: string;
}

export const useDashboardData = () => {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DashboardTab>('documents');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [totalDocuments, setTotalDocuments] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [signatureRequests, setSignatureRequests] = useState<SignatureRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: '',
    company: ''
  });

  const [certificateModalOpen, setCertificateModalOpen] = useState<boolean>(false);
  const [selectedCertificate, setSelectedCertificate] = useState<Certificate | null>(null);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [previewModalOpen, setPreviewModalOpen] = useState<boolean>(false);
  const [selectedDocument, setSelectedDocument] = useState<Document | null>(null);

  // Calculate total pages
  const totalPages = Math.ceil(totalDocuments / pageSize);

  useEffect(() => {
    if (user) {
      fetchUserData();
    }
  }, [user, currentPage]);

  const fetchUserData = async () => {
    if (!user?.id) return;

    try {
      setLoading(true);

      // Fetch user profile
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (profileError) {
        console.error('Error fetching profile:', profileError);
        throw profileError;
      }

      // Fetch total count of documents
      const { count: totalCount, error: countError } = await supabase
        .from('documents')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id);

      if (countError) {
        console.error('Error counting documents:', countError);
      }

      setTotalDocuments(totalCount || 0);

      // Fetch user documents with pagination
      const from = (currentPage - 1) * pageSize;
      const to = from + pageSize - 1;

      const { data: documentsData, error: documentsError } = await supabase
        .from('documents')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .range(from, to);

      if (documentsError) {
        console.error('Error fetching documents:', documentsError);
        throw documentsError;
      }

      // Fetch signature requests where user is the sender
      const { data: requestsData, error: requestsError } = await supabase
        .from('signature_requests')
        .select(`
          *,
          documents!inner(title),
          signature_recipients(name, email, status, signed_at)
        `)
        .eq('sender_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20); // Limit signature requests to 20

      if (requestsError) {
        console.error('Error fetching signature requests:', requestsError);
        throw requestsError;
      }

      // Transform signature requests data
      const transformedRequests = requestsData.map((request) => ({
        id: request.id,
        documentTitle: request.documents?.title || 'Unknown Document',
        status: request.status,
        recipients: request.signature_recipients || [],
        created_at: request.created_at,
        expires_at: request.expires_at,
        completed_at: request.completed_at
      }));

      setProfile(profileData);
      // documents.status is CHECK-constrained to DocumentStatus in the
      // schema; the generated types carry it as plain string — narrow once
      // at this boundary so every `d.status === ...` below is compiler-checked.
      setDocuments((documentsData as Document[]) || []);
      setSignatureRequests(transformedRequests);
      setEditForm({
        full_name: profileData?.full_name || '',
        company: profileData?.company || ''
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

  // Handle page change
  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDownloadDocument = async (doc: Document) => {
    try {
      // Get public URL from Supabase Storage
      const { data, error } = await supabase
        .storage
        .from('documents')
        .createSignedUrl(doc.file_path, 60); // URL valid for 60 seconds

      if (error) {
        throw error;
      }

      // Create a temporary link to download the file
      const link = document.createElement('a');
      link.href = data.signedUrl;
      link.download = doc.file_name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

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

  // Issue #46 item 4: download the ASSEMBLED, fully-signed PDF — the plain
  // Download above fetches the original upload, not the signed copy.
  const handleDownloadSignedDocument = async (doc: Document) => {
    try {
      const { data, error } = await supabase.functions.invoke('completed-document', {
        body: { documentId: doc.id },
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
          title: 'Signed document downloaded',
          description: `Successfully downloaded the signed copy of ${doc.title}`,
        });
        return;
      }
      if (outcome.kind === 'not-ready') {
        toast({
          title: 'Signed copy not ready',
          description: 'The signed copy has not been assembled for this document yet.',
        });
        return;
      }
      throw new Error(outcome.message);
    } catch (signedError) {
      console.error('Error downloading signed document:', signedError);
      toast({
        title: 'Signed download failed',
        description: signedError instanceof Error ? signedError.message : 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleEditProfile = async () => {
    if (!user?.id) return;

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: editForm.full_name,
          company: editForm.company,
          updated_at: new Date().toISOString()
        })
        .eq('user_id', user.id);

      if (error) {
        throw error;
      }

      // Invalidate profile cache
      queryClient.invalidateQueries({ queryKey: ['profile', user.id] });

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
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resend-signature-request`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ requestId }),
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to resend request');
      }

      // Invalidate cache
      queryClient.invalidateQueries({ queryKey: ['signature-requests', user?.id] });

      toast({
        title: 'Request resent',
        description: 'The signature request has been sent again',
      });

      // Refresh data to update status
      await fetchUserData();
    } catch (error) {
      console.error('Error resending request:', error);
      toast({
        title: 'Failed to resend',
        description: error instanceof Error ? error.message : 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleVoidRequest = async (requestId: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/void-signature-request`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ requestId }),
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to void request');
      }

      // Invalidate cache
      queryClient.invalidateQueries({ queryKey: ['signature-requests', user?.id] });

      toast({
        title: 'Request voided',
        description: 'The signature request has been voided',
      });

      // Refresh data to update status
      await fetchUserData();
    } catch (error) {
      console.error('Error voiding request:', error);
      toast({
        title: 'Failed to void',
        description: error instanceof Error ? error.message : 'Please try again later',
        variant: 'destructive',
      });
    }
  };

  const handleValidateSignature = async (documentId: string) => {
    try {
      setVerifying(true);

      // Fetch certificate for the document
      const { data: certificateData, error: certificateError } = await supabase
        .from('certificates')
        .select('*')
        .eq('document_id', documentId)
        .order('generated_at', { ascending: false })
        .limit(1)
        .single();

      if (certificateError) {
        throw new Error('No certificate found for this document');
      }

      const document = documents.find(doc => doc.id === documentId);

      setSelectedCertificate({
        id: certificateData.id,
        documentTitle: document?.title || 'Unknown Document',
        status: certificateData.status,
        created_at: certificateData.generated_at,
        hash: certificateData.hash_value
      });
      setCertificateModalOpen(true);
    } catch (error) {
      console.error('Error validating signature:', error);
      toast({
        title: 'Validation failed',
        description: error instanceof Error ? error.message : 'Please try again later',
        variant: 'destructive',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyCertificate = async () => {
    if (!selectedCertificate) return;

    try {
      setVerifying(true);

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-certificate/verify`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ certificateId: selectedCertificate.id }),
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to verify certificate');
      }

      const data = await response.json();

      if (data.isValid) {
        toast({
          title: 'Certificate verified',
          description: 'The document certificate is valid',
        });
      } else {
        toast({
          title: 'Certificate invalid',
          description: data.reason || 'The certificate could not be verified',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Error verifying certificate:', error);
      toast({
        title: 'Verification failed',
        description: error instanceof Error ? error.message : 'Please try again later',
        variant: 'destructive',
      });
    } finally {
      setVerifying(false);
    }
  };


  const getSubscriptionProgress = () => {
    if (!profile) return 0;
    const maxDocuments = documentLimitFor(profile.subscription_status);
    return Math.min((documents.length / maxDocuments) * 100, 100);
  };

  const getDocumentPreviewUrl = (doc: Document): string => {
    const { data } = supabase
      .storage
      .from('documents')
      .getPublicUrl(doc.file_path);
    return data.publicUrl;
  };

  return {
    user,
    activeTab,
    setActiveTab,
    profile,
    documents,
    totalDocuments,
    currentPage,
    pageSize,
    totalPages,
    signatureRequests,
    loading,
    editDialogOpen,
    setEditDialogOpen,
    editForm,
    setEditForm,
    certificateModalOpen,
    setCertificateModalOpen,
    selectedCertificate,
    verifying,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    previewModalOpen,
    setPreviewModalOpen,
    selectedDocument,
    setSelectedDocument,
    handlePageChange,
    handleDownloadDocument,
    handleDownloadSignedDocument,
    handleEditProfile,
    handleSignOut,
    handleResendRequest,
    handleVoidRequest,
    handleValidateSignature,
    handleVerifyCertificate,
    getSubscriptionProgress,
    getDocumentPreviewUrl,
  };
};

export type DashboardController = ReturnType<typeof useDashboardData>;
