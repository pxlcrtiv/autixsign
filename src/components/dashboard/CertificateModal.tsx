import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { FileSignature } from "lucide-react";
import type { DashboardController } from '@/hooks/useDashboardData';

const CertificateModal = ({ controller }: { controller: DashboardController }) => {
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
  );
};

export default CertificateModal;
