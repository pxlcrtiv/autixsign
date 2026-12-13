import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SignaturePad } from "@/components/SignaturePad";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errorHandler";
import { CheckCircle, FileText, Loader2 } from "lucide-react";

// The page talks to the database exclusively through token-validated RPCs:
// get_signing_context returns exactly one context (or null for an unknown or
// expired token), decline_signing performs the decline. Direct table access
// is what made the old open RLS policies exploitable — a test fails if a
// .from() query ever reappears here.
type SigningContext = NonNullable<
  Database["public"]["Functions"]["get_signing_context"]["Returns"]
>;

export default function SigningPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [context, setContext] = useState<SigningContext | null>(null);
  const [documentUrl, setDocumentUrl] = useState("");
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [declineDialogOpen, setDeclineDialogOpen] = useState(false);
  const [completedUrl, setCompletedUrl] = useState<string | null>(null);

  useEffect(() => {
    fetchSigningData();
  }, [token]);

  const fetchSigningData = async () => {
    if (!token) return;

    try {
      const { data, error } = await supabase.rpc("get_signing_context", {
        p_token: token,
      });

      if (error) throw error;

      if (!data) {
        // Unknown or expired token: show the invalid-request state below.
        toast.error("Invalid or expired signature request");
        return;
      }

      if (data.recipient.status === "signed") {
        setCompleted(true);
      }

      setContext(data);

      // Get document URL through the token-validated preview function —
      // the browser cannot create storage signed URLs itself (storage RLS),
      // which is why anonymous signers used to see the fallback (ticket #42).
      const { data: preview, error: previewError } = await supabase.functions.invoke(
        "get-signing-preview",
        { body: { token } }
      );
      if (!previewError && preview?.url) {
        setDocumentUrl(preview.url);
      }
    } catch (error) {
      console.error("Error fetching signing data:", error);
      toast.error("Invalid or expired signature request");
    } finally {
      setLoading(false);
    }
  };

  const handleSign = () => {
    setShowSignaturePad(true);
  };

  const handleSaveSignature = async (signatureData: string) => {
    setSigning(true);

    try {
      const { data, error } = await supabase.functions.invoke("complete-signature", {
        body: {
          token,
          signatureData,
          signedFields: [],
        },
      });

      if (error) throw error;
      // The assembled document (ticket #33) — present when this signature
      // completed the request and process-pdf succeeded.
      setCompletedUrl((data as { completedDocumentUrl?: string } | null)?.completedDocumentUrl ?? null);

      toast.success("Document signed successfully!");
      setCompleted(true);
      setShowSignaturePad(false);
    } catch (error) {
      console.error("Error signing document:", error);
      toast.error(getErrorMessage(error) || "Failed to sign document");
    } finally {
      setSigning(false);
    }
  };

  const handleDecline = async () => {
    // The decline button is only rendered once the signing context was
    // fetched, which requires a token in the URL.
    if (!token) return;

    try {
      const { error } = await supabase.rpc("decline_signing", {
        p_token: token,
      });

      if (error) throw error;

      toast.success("Signature request declined");
      navigate("/");
    } catch (error) {
      console.error("Error declining:", error);
      toast.error("Failed to decline request");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (completed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <Card className="max-w-md w-full">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
            <CardTitle>Document Signed!</CardTitle>
            <CardDescription>
              Thank you for signing this document. All parties will be notified.
            </CardDescription>
          </CardHeader>
          {completedUrl && (
            <CardContent className="text-center">
              <Button variant="outline" onClick={() => window.open(completedUrl, '_blank', 'noopener')}>
                Download completed document
              </Button>
            </CardContent>
          )}
        </Card>
      </div>
    );
  }

  if (!context) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <Card className="max-w-md w-full">
          <CardHeader>
            <CardTitle>Invalid Request</CardTitle>
            <CardDescription>
              This signature request is invalid or has expired.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="container mx-auto max-w-4xl">
        <Card>
          <CardHeader>
            <div className="flex items-start gap-4">
              <FileText className="w-10 h-10 text-primary" />
              <div className="flex-1">
                <CardTitle>{context.request.title}</CardTitle>
                <CardDescription>
                  From: {context.request.sender_id}
                </CardDescription>
                {context.request.message && (
                  <p className="mt-2 text-sm">{context.request.message}</p>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            <div>
              <h3 className="font-semibold mb-2">Document Preview</h3>
              {documentUrl ? (
                <div className="border rounded-lg overflow-hidden">
                  <iframe
                    src={documentUrl}
                    className="w-full h-[600px]"
                    title="Document Preview"
                  />
                </div>
              ) : (
                <div className="border border-dashed rounded-lg p-8 text-center text-muted-foreground">
                  Document preview not available
                </div>
              )}
            </div>

            {showSignaturePad ? (
              <div>
                <h3 className="font-semibold mb-4">Sign Here</h3>
                <SignaturePad
                  onSave={handleSaveSignature}
                  onCancel={() => setShowSignaturePad(false)}
                />
              </div>
            ) : (
              <div className="flex gap-2">
                <Button onClick={handleSign} className="flex-1" disabled={signing}>
                  Sign Document
                </Button>
                <Button onClick={() => setDeclineDialogOpen(true)} variant="outline">
                  Decline
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={declineDialogOpen} onOpenChange={setDeclineDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline Signature Request</DialogTitle>
            <DialogDescription>
              Are you sure you want to decline this signature request? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclineDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDecline}>
              Decline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
