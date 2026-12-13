import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Plus, Send, X, FileSignature } from "lucide-react";
import { Link } from "react-router-dom";
import type { DashboardController } from '@/hooks/useDashboardData';

const RequestsTab = ({ controller }: { controller: DashboardController }) => {
  const {
    signatureRequests,
    handleResendRequest,
    handleVoidRequest,
  } = controller;

  return (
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
                              {request.recipients.map((recipient, index) => (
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
  );
};

export default RequestsTab;
