import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Info } from "lucide-react";
import PDFViewer from '../PDFViewer';
import type { DashboardController } from '@/hooks/useDashboardData';

const DocumentPreviewModal = ({ controller }: { controller: DashboardController }) => {
  const {
    previewModalOpen,
    setPreviewModalOpen,
    selectedDocument,
    getDocumentPreviewUrl,
  } = controller;

  return (
    <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
        <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">Document Preview</DialogTitle>
            <DialogDescription>
              {selectedDocument?.title || 'Previewing document'}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            {selectedDocument ? (
              <PDFViewer
                pdfUrl={getDocumentPreviewUrl(selectedDocument)}
                fields={[]}
                onFieldsUpdate={() => {}}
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
  );
};

export default DocumentPreviewModal;
