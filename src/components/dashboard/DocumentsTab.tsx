import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Plus, Download, FileDown, CheckCircle, FileText, Upload, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { documentStatusColor } from "@/lib/statusPresentation";
import type { DashboardController } from '@/hooks/useDashboardData';
import { CertificateModal } from '@/components/certificate/CertificateModal';
import DocumentPreviewModal from './DocumentPreviewModal';

const DocumentsTab = ({ controller }: { controller: DashboardController }) => {
  const { data, filters, ui, actions } = controller;

  return (
    <>
      <div className="space-y-4">
                <div className="flex justify-between items-center flex-col md:flex-row gap-4">
                  <h2 className="text-2xl font-bold text-foreground">Documents</h2>
                  <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                    <div className="flex-1 sm:flex-initial relative">
                      <Input
                        placeholder="Search documents..."
                        value={filters.searchQuery}
                        onChange={(e) => filters.setSearchQuery(e.target.value)}
                        className="pr-10"
                      />
                    </div>
                    <Select value={filters.statusFilter} onValueChange={filters.setStatusFilter}>
                      <SelectTrigger>
                        <SelectValue placeholder="Filter by status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="sent">Sent</SelectItem>
                        <SelectItem value="draft">Draft</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button asChild className="bg-primary hover:bg-primary/90 transition-colors">
                      <Link to="/upload">
                        <Plus className="w-4 h-4 mr-2" />
                        New Document
                      </Link>
                    </Button>
                  </div>
                </div>
                
                <div className="space-y-4">
                  {data.documents
                    .filter(doc => {
                      const matchesSearch = doc.title.toLowerCase().includes(filters.searchQuery.toLowerCase());
                      const matchesStatus = filters.statusFilter === 'all' || doc.status === filters.statusFilter;
                      return matchesSearch && matchesStatus;
                    })
                    .map((doc) => (
                    <Card key={doc.id} className="bg-gradient-card shadow-card">
                      <CardHeader className="pb-2">
                        <div className="flex justify-between items-start">
                          <div>
                            <CardTitle>{doc.title}</CardTitle>
                            <CardDescription>Last updated {new Date(doc.updated_at).toLocaleDateString()}</CardDescription>
                          </div>
                          <Badge variant="outline" className={`${documentStatusColor(doc.status)} text-white`}>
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
                              ui.setSelectedDocument(doc);
                              ui.setPreviewModalOpen(true);
                            }}
                          >
                            Preview
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => actions.handleDownloadDocument(doc)}>
                            <Download className="w-4 h-4 mr-1" />
                            Download
                          </Button>
                          {doc.status === 'completed' && (
                            <Button variant="ghost" size="sm" onClick={() => actions.handleDownloadSignedDocument(doc)}>
                              <FileDown className="w-4 h-4 mr-1" />
                              Signed copy
                            </Button>
                          )}
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => actions.handleValidateSignature(doc.id)}
                          >
                            <CheckCircle className="w-4 h-4 mr-1" />
                            Validate
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  
                  {data.documents.length === 0 && (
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

                  {/* Pagination Controls */}
                  {data.totalPages > 1 && (
                    <div className="flex items-center justify-between mt-6">
                      <p className="text-sm text-muted-foreground">
                        Showing {((data.currentPage - 1) * data.pageSize) + 1} to {Math.min(data.currentPage * data.pageSize, data.totalDocuments)} of {data.totalDocuments} documents
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => actions.handlePageChange(data.currentPage - 1)}
                          disabled={data.currentPage === 1}
                          className="transition-all duration-200"
                        >
                          <ChevronLeft className="w-4 h-4 mr-1" />
                          Previous
                        </Button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: Math.min(data.totalPages, 5) }, (_, i) => {
                            let pageNum;
                            if (data.totalPages <= 5) {
                              pageNum = i + 1;
                            } else if (data.currentPage <= 3) {
                              pageNum = i + 1;
                            } else if (data.currentPage >= data.totalPages - 2) {
                              pageNum = data.totalPages - 4 + i;
                            } else {
                              pageNum = data.currentPage - 2 + i;
                            }

                            return (
                              <Button
                                key={pageNum}
                                variant={data.currentPage === pageNum ? "default" : "outline"}
                                size="sm"
                                onClick={() => actions.handlePageChange(pageNum)}
                                className="w-10 h-10 transition-all duration-200"
                              >
                                {pageNum}
                              </Button>
                            );
                          })}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => actions.handlePageChange(data.currentPage + 1)}
                          disabled={data.currentPage === data.totalPages}
                          className="transition-all duration-200"
                        >
                          Next
                          <ChevronRight className="w-4 h-4 ml-1" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

      <DocumentPreviewModal controller={controller} />
      <CertificateModal
        controller={controller.certificate}
        description="View detailed information about your document certificate"
      />
    </>
  );
};

export default DocumentsTab;
