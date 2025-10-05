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
import { toast } from "sonner";
import { ArrowLeft, Plus, X } from "lucide-react";

interface Recipient {
  name: string;
  email: string;
  role: "signer" | "approver" | "cc";
}

export default function SendDocument() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [documents, setDocuments] = useState<any[]>([]);
  const [selectedDocument, setSelectedDocument] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([
    { name: "", email: "", role: "signer" },
  ]);
  const [expiresAt, setExpiresAt] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetchDocuments();
  }, [user]);

  const fetchDocuments = async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from("documents")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching documents:", error);
      return;
    }

    setDocuments(data || []);
  };

  const addRecipient = () => {
    setRecipients([...recipients, { name: "", email: "", role: "signer" }]);
  };

  const removeRecipient = (index: number) => {
    if (recipients.length === 1) return;
    setRecipients(recipients.filter((_, i) => i !== index));
  };

  const updateRecipient = (index: number, field: keyof Recipient, value: string) => {
    const updated = [...recipients];
    updated[index] = { ...updated[index], [field]: value };
    setRecipients(updated);
  };

  const handleSend = async () => {
    if (!selectedDocument || !title || recipients.some((r) => !r.name || !r.email)) {
      toast.error("Please fill in all required fields");
      return;
    }

    setSending(true);

    try {
      const { data, error } = await supabase.functions.invoke("send-signature-request", {
        body: {
          documentId: selectedDocument,
          title,
          message,
          recipients,
          expiresAt: expiresAt || null,
        },
      });

      if (error) throw error;

      toast.success("Signature request sent successfully!");
      navigate("/dashboard");
    } catch (error: any) {
      console.error("Error sending signature request:", error);
      toast.error(error.message || "Failed to send signature request");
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

        <Card>
          <CardHeader>
            <CardTitle>Send Document for Signature</CardTitle>
            <CardDescription>
              Select a document and add recipients who need to sign
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="document">Select Document</Label>
              <Select value={selectedDocument} onValueChange={setSelectedDocument}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a document" />
                </SelectTrigger>
                <SelectContent>
                  {documents.map((doc) => (
                    <SelectItem key={doc.id} value={doc.id}>
                      {doc.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="title">Request Title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Contract Signature Request"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="message">Message (Optional)</Label>
              <Textarea
                id="message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Add a message to recipients..."
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="expires">Expiration Date (Optional)</Label>
              <Input
                id="expires"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                min={new Date().toISOString().split("T")[0]}
              />
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label>Recipients</Label>
                <Button onClick={addRecipient} variant="outline" size="sm">
                  <Plus className="w-4 h-4 mr-2" />
                  Add Recipient
                </Button>
              </div>

              {recipients.map((recipient, index) => (
                <Card key={index}>
                  <CardContent className="pt-6">
                    <div className="flex gap-4">
                      <div className="flex-1 space-y-4">
                        <div>
                          <Label>Name</Label>
                          <Input
                            value={recipient.name}
                            onChange={(e) =>
                              updateRecipient(index, "name", e.target.value)
                            }
                            placeholder="John Doe"
                          />
                        </div>

                        <div>
                          <Label>Email</Label>
                          <Input
                            type="email"
                            value={recipient.email}
                            onChange={(e) =>
                              updateRecipient(index, "email", e.target.value)
                            }
                            placeholder="john@example.com"
                          />
                        </div>

                        <div>
                          <Label>Role</Label>
                          <Select
                            value={recipient.role}
                            onValueChange={(value) =>
                              updateRecipient(index, "role", value)
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="signer">Signer</SelectItem>
                              <SelectItem value="approver">Approver</SelectItem>
                              <SelectItem value="cc">CC</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {recipients.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeRecipient(index)}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex gap-2 pt-4">
              <Button
                onClick={handleSend}
                disabled={sending}
                className="flex-1"
              >
                {sending ? "Sending..." : "Send for Signature"}
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate("/dashboard")}
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}