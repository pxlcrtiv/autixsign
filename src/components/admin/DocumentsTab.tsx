import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { FileSignature, RefreshCw } from 'lucide-react';
import { documentStatusVariant } from "@/lib/statusPresentation";
import type { AdminDashboardController } from '@/hooks/useAdminData';

interface DocumentsTabProps {
  controller: AdminDashboardController;
}

export const DocumentsTab = ({ controller }: DocumentsTabProps) => {
  const { documents, handleViewCertificate, handleRebuildCompletedDocument } = controller;

  return (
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
                              variant="outline"
                              size="sm"
                              onClick={() => handleRebuildCompletedDocument(doc)}
                            >
                              <RefreshCw className="h-4 w-4 mr-2" />
                              Rebuild
                            </Button>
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
  );
};
