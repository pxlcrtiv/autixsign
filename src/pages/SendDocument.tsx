import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errorHandler";
import type { Database } from "@/integrations/supabase/types";
import { emailSchema } from "@/lib/validation";
import PDFViewer from "@/components/PDFViewer";
import { ArrowLeft, Plus, X, ArrowUp, ArrowDown, AlertCircle, CheckCircle, Send, Mail, HelpCircle, FileSignature, FileText, Lock, Edit3, Eye } from "lucide-react";

interface Recipient {
  id: string;
  name: string;
  email: string;
  role: "signer" | "approver" | "cc";
}

type DocumentRow = Database['public']['Tables']['documents']['Row'];

interface PDFField {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'signature' | 'text' | 'date' | 'checkbox';
  required: boolean;
  recipientIndex?: number;
}

export default function SendDocument() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [selectedDocument, setSelectedDocument] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([
    { id: Date.now().toString(), name: "", email: "", role: "signer" },
  ]);
  const [expiresAt, setExpiresAt] = useState("");
  const [sending, setSending] = useState(false);
  const [emailErrors, setEmailErrors] = useState<Record<number, boolean>>({});
  const [showEmailHints, setShowEmailHints] = useState(false);
  const [documentInfo, setDocumentInfo] = useState<DocumentRow | null | undefined>(null);
  const [watermarkEnabled, setWatermarkEnabled] = useState<boolean>(false);
  const [watermarkText, setWatermarkText] = useState<string>('Confidential - Draft');
  const [pdfFields, setPdfFields] = useState<PDFField[]>([]);
  const [showFieldPlacement, setShowFieldPlacement] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string>("");

  useEffect(() => {
    fetchDocuments();
  }, [user]);

  // Get document info when a document is selected
  useEffect(() => {
    if (selectedDocument && documents.length > 0) {
      const doc = documents.find(d => d.id === selectedDocument);
      setDocumentInfo(doc);
      if (doc && !title) {
        setTitle(doc.title || '');
      }

      // Get PDF URL from Supabase Storage
      if (doc?.file_path) {
        const { data } = supabase
          .storage
          .from('documents')
          .getPublicUrl(doc.file_path);
        setPdfUrl(data.publicUrl);
      }
    } else {
      setDocumentInfo(null);
      setPdfUrl("");
    }
  }, [selectedDocument, documents, title]);

  const fetchDocuments = async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from("documents")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching documents:", error);
        toast.error("Failed to load your documents. Please try again.");
        return;
      }

      setDocuments(data || []);
    } catch (error) {
      console.error("Unexpected error fetching documents:", error);
      toast.error("An unexpected error occurred. Please try again later.");
    }
  };

  const addRecipient = () => {
    setRecipients([...recipients, { 
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9), 
      name: "", 
      email: "", 
      role: "signer" 
    }]);
  };

  const removeRecipient = (index: number) => {
    if (recipients.length === 1) return;
    setRecipients(recipients.filter((_, i) => i !== index));
  };

  // Single source of truth: the shared schema (same as the signup gate)
  const isValidEmail = (email: string): boolean =>
    emailSchema.safeParse(email).success;

  const updateRecipient = (index: number, field: keyof Recipient, value: string) => {
    const existing = recipients[index];
    if (!existing) return;

    const updated = [...recipients];
    updated[index] = { ...existing, [field]: value };
    setRecipients(updated);

    // Validate email if that's the field being updated
    if (field === 'email') {
      const errors = { ...emailErrors };
      errors[index] = Boolean(value) && !isValidEmail(value);
      setEmailErrors(errors);
    }
  };

  // Function to move recipient up in the list
  const moveRecipientUp = (index: number) => {
    if (index <= 0) return;
    
    const updated = [...recipients];
    const current = updated[index];
    const previous = updated[index - 1];
    if (!current || !previous) return;

    [updated[index], updated[index - 1]] = [previous, current];
    setRecipients(updated);
    
    // Revalidate emails after reordering
    const newErrors: Record<number, boolean> = {};
    updated.forEach((recipient, i) => {
      if (recipient.email && !isValidEmail(recipient.email)) {
        newErrors[i] = true;
      }
    });
    setEmailErrors(newErrors);
  };

  // Function to move recipient down in the list
  const moveRecipientDown = (index: number) => {
    if (index >= recipients.length - 1) return;
    
    const updated = [...recipients];
    const current = updated[index];
    const next = updated[index + 1];
    if (!current || !next) return;

    [updated[index], updated[index + 1]] = [next, current];
    setRecipients(updated);
    
    // Revalidate emails after reordering
    const newErrors: Record<number, boolean> = {};
    updated.forEach((recipient, i) => {
      if (recipient.email && !isValidEmail(recipient.email)) {
        newErrors[i] = true;
      }
    });
    setEmailErrors(newErrors);
  };

  const handleSend = async () => {
    // Comprehensive form validation
    if (!selectedDocument) {
      toast.error("Please select a document");
      return;
    }

    if (!title.trim()) {
      toast.error("Please enter a request title");
      return;
    }

    // Validate all recipients
    const hasEmptyRequiredFields = recipients.some((r) => !r.name.trim() || !r.email.trim());
    const hasInvalidEmails = Object.values(emailErrors).some(error => error);
    const hasOnlyCCRecipients = recipients.every(r => r.role === 'cc');

    if (hasEmptyRequiredFields) {
      toast.error("Please fill in all recipient name and email fields");
      setShowEmailHints(true);
      return;
    }

    if (hasInvalidEmails) {
      toast.error("Please fix all invalid email addresses");
      setShowEmailHints(true);
      return;
    }

    if (hasOnlyCCRecipients) {
      toast.error("You must add at least one signer or approver");
      return;
    }

    // Validate expiration date
    if (expiresAt) {
      const selectedDate = new Date(expiresAt);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (selectedDate < today) {
        toast.error("Expiration date cannot be in the past");
        return;
      }
    }

    setSending(true);

    try {
      // Show processing toast
      toast("Processing your signature request...", { duration: 0 });

      const { data, error } = await supabase.functions.invoke("send-signature-request", {
        body: {
          documentId: selectedDocument,
          title,
          message,
          recipients: recipients.map(r => ({ name: r.name, email: r.email, role: r.role })),
          expiresAt: expiresAt || null,
          watermark: {
            enabled: watermarkEnabled,
            text: watermarkText,
            type: 'text'
          },
          fields: pdfFields.length > 0 ? pdfFields : undefined,
        },
      });

      if (error) throw error;

      // Replace processing toast with success
      toast.dismiss();
      if (watermarkEnabled && data?.watermarkApplied === false) {
        // Never fail the send silently: recipients would read the
        // unwatermarked original while the sender sees plain success.
        toast.error(
          "Signature request sent, but watermarking failed — recipients will see the original document."
        );
      } else {
        toast.success("Signature request sent successfully!");
      }

      // Add delay before navigation for the user to see the success message
      setTimeout(() => {
        navigate("/dashboard");
      }, 1500);
    } catch (error) {
      console.error("Error sending signature request:", error);
      toast.dismiss();
      toast.error(getErrorMessage(error) || "Failed to send signature request");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto p-6 max-w-4xl">
        <Button
          variant="ghost"
          onClick={() => navigate("/dashboard")}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        <Card className="border-shadow-lg transition-all duration-300 hover:shadow-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" />
              Send Document for Signature
            </CardTitle>
            <CardDescription>
              Select a document, add recipients, and send for signature collection
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Document Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="document" className="text-sm font-medium">Select Document</Label>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Choose the document you want to send for signature</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Select value={selectedDocument} onValueChange={setSelectedDocument}>
                <SelectTrigger className="border-shadow-sm">
                  <SelectValue placeholder="Choose a document" />
                </SelectTrigger>
                <SelectContent>
                  {documents.length > 0 ? (
                    documents.map((doc) => (
                      <SelectItem key={doc.id} value={doc.id}>
                        {doc.title}
                      </SelectItem>
                    ))
                  ) : (
                    // Radix throws on value="" (crashed the whole page for
                    // zero-document accounts — caught by the e2e suite)
                    <SelectItem disabled value="__no_documents__">No documents available</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Document Preview */}
            {documentInfo && (
              <Alert className="bg-blue-50 border-blue-200">
                <FileText className="h-4 w-4 text-blue-600 mr-2" />
                <AlertDescription className="text-blue-800">
                  <strong>Selected Document:</strong> {documentInfo.title} ({documentInfo.file_name})
                  <br />
                  <span className="text-xs opacity-80">Created on {new Date(documentInfo.created_at).toLocaleDateString()}</span>
                </AlertDescription>
              </Alert>
            )}

            {/* PDF Field Placement */}
            {documentInfo && pdfUrl && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Edit3 className="h-5 w-5 text-primary" />
                    <Label className="text-sm font-medium">Signature Fields</Label>
                    {pdfFields.length > 0 && (
                      <Badge variant="outline" className="bg-primary/5 text-primary">
                        {pdfFields.length} field{pdfFields.length > 1 ? 's' : ''}
                      </Badge>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowFieldPlacement(!showFieldPlacement)}
                    className="transition-all duration-200"
                  >
                    {showFieldPlacement ? (
                      <>
                        <Eye className="w-4 h-4 mr-2" />
                        Hide Preview
                      </>
                    ) : (
                      <>
                        <Edit3 className="w-4 h-4 mr-2" />
                        Add Fields
                      </>
                    )}
                  </Button>
                </div>

                {showFieldPlacement && (
                  <div className="space-y-2">
                    <Alert className="bg-amber-50 border-amber-200">
                      <HelpCircle className="h-4 w-4 text-amber-600 mr-2" />
                      <AlertDescription className="text-amber-800 text-sm">
                        Click on the document to add signature or text fields. Drag fields to reposition them. Fields will be assigned to recipients in order.
                      </AlertDescription>
                    </Alert>
                    <PDFViewer
                      pdfUrl={pdfUrl}
                      fields={pdfFields}
                      onFieldsUpdate={setPdfFields}
                      isEditing={true}
                      recipientCount={recipients.filter(r => r.role !== 'cc').length}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Request Title */}
            <div className="space-y-2">
              <Label htmlFor="title" className="text-sm font-medium">Request Title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Contract Signature Request"
                className="border-shadow-sm transition-all duration-200 focus:ring-2 focus:ring-primary/20"
              />
              <p className="text-xs text-muted-foreground">This will appear as the subject of your signature request email</p>
            </div>

            {/* Message */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="message" className="text-sm font-medium">Message (Optional)</Label>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>A personal message to include with your signature request</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Textarea
                id="message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Dear [Recipient],\n\nPlease review and sign the attached document at your earliest convenience.\n\nBest regards,\n[Your Name]"
                rows={4}
                className="border-shadow-sm transition-all duration-200 focus:ring-2 focus:ring-primary/20"
              />
            </div>

            {/* Expiration Date */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="expires" className="text-sm font-medium">Expiration Date (Optional)</Label>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>The date after which the signature request will expire</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Input
                id="expires"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                min={new Date().toISOString().split("T")[0]}
                className="border-shadow-sm transition-all duration-200 focus:ring-2 focus:ring-primary/20"
              />
              <p className="text-xs text-muted-foreground">If not specified, the request will remain active indefinitely</p>
            </div>

            {/* Watermark Settings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-primary" />
                  <Label className="text-sm font-medium">Document Watermark</Label>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Add a visible watermark to the document for security purposes</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm">Enable Watermark</Label>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setWatermarkEnabled(!watermarkEnabled)}
                    className={`w-12 ${watermarkEnabled ? 'bg-primary text-white border-primary' : 'bg-transparent'}`}
                  >
                    {watermarkEnabled ? 'On' : 'Off'}
                  </Button>
                </div>
                {watermarkEnabled && (
                  <div className="space-y-1">
                    <Label htmlFor="watermark-text" className="text-sm">Watermark Text</Label>
                    <Input
                      id="watermark-text"
                      value={watermarkText}
                      onChange={(e) => setWatermarkText(e.target.value)}
                      placeholder="e.g., Confidential or Draft"
                      className="border-shadow-sm transition-all duration-200 focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Recipients Section */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Label className="text-sm font-medium">Recipients</Label>
                  <Badge variant="outline" className="bg-primary/5 text-primary">{recipients.length}</Badge>
                </div>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button 
                        onClick={addRecipient} 
                        variant="outline" 
                        size="sm"
                        className="transition-all duration-200 hover:bg-primary/5"
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Add Recipient
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Add another person to receive or sign the document</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>

              {showEmailHints && (
                <Alert className="bg-amber-50 border-amber-200">
                  <AlertCircle className="h-4 w-4 text-amber-600 mr-2" />
                  <AlertDescription className="text-amber-800 text-sm">
                    All recipients must have valid email addresses and at least one recipient must be a Signer or Approver
                  </AlertDescription>
                </Alert>
              )}

              {recipients.map((recipient, index) => (
                <Card 
                  key={recipient.id} 
                  className={`border-shadow-md transition-all duration-300 hover:shadow-sm ${index > 0 ? 'mt-4' : ''}`}
                >
                  <CardContent className="pt-6">
                    <div className="flex gap-4">
                      <div className="flex-1 space-y-4">
                        {/* Recipient Name */}
                        <div>
                          <Label htmlFor={`recipient-name-${recipient.id}`} className="text-sm font-medium">Name</Label>
                          <Input
                            id={`recipient-name-${recipient.id}`}
                            value={recipient.name}
                            onChange={(e) =>
                              updateRecipient(index, "name", e.target.value)
                            }
                            placeholder="John Doe"
                            className="border-shadow-sm transition-all duration-200 focus:ring-2 focus:ring-primary/20"
                          />
                        </div>

                        {/* Recipient Email with Validation */}
                        <div>
                          <Label htmlFor={`recipient-email-${recipient.id}`} className="text-sm font-medium">Email</Label>
                          <div className="relative">
                            <Input
                              id={`recipient-email-${recipient.id}`}
                              type="email"
                              value={recipient.email}
                              onChange={(e) =>
                                updateRecipient(index, "email", e.target.value)
                              }
                              placeholder="john@example.com"
                              className={`border-shadow-sm transition-all duration-200 focus:ring-2 ${emailErrors[index] ? 'border-destructive focus:ring-destructive/20' : 'focus:ring-primary/20'}`}
                              aria-describedby={emailErrors[index] ? `email-error-${recipient.id}` : undefined}
                            />
                            {emailErrors[index] && (
                              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                <AlertCircle className="h-4 w-4 text-destructive" />
                              </div>
                            )}
                            {recipient.email && !emailErrors[index] && (
                              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                <CheckCircle className="h-4 w-4 text-green-500" />
                              </div>
                            )}
                          </div>
                          {emailErrors[index] && (
                            <p id={`email-error-${recipient.id}`} className="text-sm text-destructive mt-1">
                              Please enter a valid email address.
                            </p>
                          )}
                        </div>

                        {/* Recipient Role with Tooltips */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <Label className="text-sm font-medium">Role</Label>
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <HelpCircle className="h-4 w-4 text-muted-foreground cursor-help" />
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Signer: Can sign the document</p>
                                  <p>Approver: Can approve but not sign</p>
                                  <p>CC: Receives a copy but can't sign or approve</p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          </div>
                          <Select
                            value={recipient.role}
                            onValueChange={(value) =>
                              updateRecipient(index, "role", value)
                            }
                          >
                            <SelectTrigger className="border-shadow-sm">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="signer">
                                <div className="flex items-center gap-2">
                                  <FileSignature className="h-3.5 w-3.5" />
                                  <span>Signer</span>
                                </div>
                              </SelectItem>
                              <SelectItem value="approver">
                                <div className="flex items-center gap-2">
                                  <CheckCircle className="h-3.5 w-3.5" />
                                  <span>Approver</span>
                                </div>
                              </SelectItem>
                              <SelectItem value="cc">
                                <div className="flex items-center gap-2">
                                  <Mail className="h-3.5 w-3.5" />
                                  <span>CC</span>
                                </div>
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {/* Recipient Actions */}
                      <div className="flex flex-col items-center gap-2">
                        {/* Reorder Buttons */}
                        <div className="flex flex-col gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => moveRecipientUp(index)}
                            disabled={index === 0}
                            className="h-8 w-8 transition-all duration-200"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => moveRecipientDown(index)}
                            disabled={index === recipients.length - 1}
                            className="h-8 w-8 transition-all duration-200"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        {/* Remove Button */}
                        {recipients.length > 1 && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeRecipient(index)}
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/5 transition-colors duration-200 mt-auto"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3 pt-4 border-t border-border/30">
              <Button
                onClick={handleSend}
                disabled={sending}
                className="flex-1 bg-gradient-primary hover:opacity-95 text-white transition-all duration-300 shadow-md hover:shadow-lg"
              >
                {sending ? (
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    <span>Sending...</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2">
                    <Send className="h-4 w-4" />
                    <span>Send for Signature</span>
                  </div>
                )}
              </Button>
              <Button
                variant="secondary"
                onClick={() => navigate("/dashboard")}
                className="transition-all duration-200"
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Footer information */}
        <div className="mt-8 text-center text-xs text-muted-foreground">
          <p>By sending this document, you agree to our terms of service and privacy policy.</p>
          <p className="mt-1">All signatures are legally binding and secure.</p>
        </div>
      </div>
    </div>
  );
}