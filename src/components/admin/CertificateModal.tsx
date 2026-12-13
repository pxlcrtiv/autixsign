import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { FileSignature } from 'lucide-react';
import type { AdminDashboardController } from '@/hooks/useAdminData';

interface CertificateModalProps {
  controller: AdminDashboardController;
}

export const CertificateModal = ({ controller }: CertificateModalProps) => {
  const {
    certificateModalOpen,
    setCertificateModalOpen,
    selectedCertificate,
    verifying,
    handleVerifyCertificate,
  } = controller;

  return (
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
  );
};
