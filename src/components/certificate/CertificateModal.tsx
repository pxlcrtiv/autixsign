import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { FileSignature } from 'lucide-react';

// Ticket #39 item 3: one certificate modal for both surfaces. The dashboard
// (79 lines) and admin (124 lines) variants shared ~60% of their markup —
// the core fields below are identical, and the admin-only rows sit behind
// showExtendedDetails so each caller keeps the exact surface it had before.

/** The five fields every caller provides; extended fields are optional. */
export interface CertificateView {
  id: string;
  status: string;
  documentTitle: string;
  created_at: string;
  hash: string;
  type?: 'standard' | 'enhanced';
  verificationLevel?: 'standard' | 'advanced';
  blockchain_timestamp?: string;
}

/**
 * The slice of either controller this modal consumes. Both
 * DashboardController and AdminDashboardController satisfy it structurally
 * (their selectedCertificate types are narrower, which is fine — the modal
 * only reads).
 */
export interface CertificateModalController {
  certificateModalOpen: boolean;
  setCertificateModalOpen: (open: boolean) => void;
  selectedCertificate: CertificateView | null;
  verifying: boolean;
  handleVerifyCertificate: () => void;
}

export interface CertificateModalProps {
  controller: CertificateModalController;
  /** Dialog description — the two surfaces worded it slightly differently. */
  description: string;
  /** Admin surface: type / verification-level rows and enhanced sections. */
  showExtendedDetails?: boolean;
}

export const CertificateModal = ({
  controller,
  description,
  showExtendedDetails = false,
}: CertificateModalProps) => {
  const {
    certificateModalOpen,
    setCertificateModalOpen,
    selectedCertificate,
    verifying,
    handleVerifyCertificate,
  } = controller;

  const enhanced = Boolean(showExtendedDetails && selectedCertificate?.type === 'enhanced');

  return (
    <Dialog open={certificateModalOpen} onOpenChange={setCertificateModalOpen}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Document Certificate</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {selectedCertificate && (
          <div className="space-y-6">
            <div className="space-y-4">
              <div
                className={`border rounded-lg p-6 text-center ${
                  enhanced
                    ? 'bg-gradient-to-br from-primary/20 to-destructive/20 border-destructive/30'
                    : 'bg-primary/10 border-primary/20'
                }`}
              >
                <FileSignature
                  className={`h-16 w-16 mx-auto mb-4 ${
                    enhanced ? 'text-destructive animate-pulse' : 'text-primary'
                  }`}
                />
                <h3 className="text-xl font-bold text-foreground">Certificate Details</h3>
                {enhanced && (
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

                {showExtendedDetails && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm text-muted-foreground">Certificate Type</Label>
                      <Badge
                        variant={selectedCertificate.type === 'enhanced' ? 'destructive' : 'secondary'}
                      >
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
                )}

                <div>
                  <Label className="text-sm text-muted-foreground">Document</Label>
                  <p className="font-medium mt-1">{selectedCertificate.documentTitle}</p>
                </div>

                <div>
                  <Label className="text-sm text-muted-foreground">Generated At</Label>
                  <p className="font-medium mt-1">
                    {new Date(selectedCertificate.created_at).toLocaleString()}
                  </p>
                </div>

                <div>
                  <Label className="text-sm text-muted-foreground">Verification Hash</Label>
                  <p className="font-mono text-sm mt-1 break-all bg-muted rounded p-2">
                    {selectedCertificate.hash}
                  </p>
                </div>

                {enhanced && (
                  <div className="space-y-3">
                    <div>
                      <Label className="text-sm text-muted-foreground">Blockchain Timestamp</Label>
                      <p className="font-medium mt-1">
                        {selectedCertificate.blockchain_timestamp
                          ? new Date(selectedCertificate.blockchain_timestamp).toLocaleString()
                          : 'Not available'}
                      </p>
                    </div>

                    <div>
                      <Label className="text-sm text-muted-foreground">
                        Enhanced Security Features
                      </Label>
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
  );
};

export default CertificateModal;
