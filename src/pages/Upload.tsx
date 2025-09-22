import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Upload as UploadIcon, FileText, X, Plus, Mail } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { useToast } from "@/hooks/use-toast";

const Upload = () => {
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [signers, setSigners] = useState([{ email: "", name: "" }]);
  const [documentTitle, setDocumentTitle] = useState("");
  const [message, setMessage] = useState("");
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setUploadedFile(e.dataTransfer.files[0]);
    }
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setUploadedFile(e.target.files[0]);
    }
  };

  const addSigner = () => {
    setSigners([...signers, { email: "", name: "" }]);
  };

  const removeSigner = (index: number) => {
    if (signers.length > 1) {
      setSigners(signers.filter((_, i) => i !== index));
    }
  };

  const updateSigner = (index: number, field: string, value: string) => {
    const updatedSigners = signers.map((signer, i) => 
      i === index ? { ...signer, [field]: value } : signer
    );
    setSigners(updatedSigners);
  };

  const handleSendForSignature = () => {
    if (!uploadedFile) {
      toast({
        title: "No document uploaded",
        description: "Please upload a document first.",
        variant: "destructive",
      });
      return;
    }

    if (!documentTitle.trim()) {
      toast({
        title: "Document title required",
        description: "Please provide a title for your document.",
        variant: "destructive",
      });
      return;
    }

    const validSigners = signers.filter(s => s.email.trim() && s.name.trim());
    if (validSigners.length === 0) {
      toast({
        title: "No signers added",
        description: "Please add at least one signer.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Document sent!",
      description: `${uploadedFile.name} has been sent to ${validSigners.length} signer(s).`,
    });

    // Navigate back to dashboard
    navigate("/dashboard");
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      
      <main className="container mx-auto px-4 pt-20 pb-12">
        <div className="max-w-4xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground mb-2">Upload Document</h1>
            <p className="text-muted-foreground">Upload your document and add signers to get started</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Upload Section */}
            <div>
              <Card className="bg-gradient-card shadow-card">
                <CardHeader>
                  <CardTitle>Document Upload</CardTitle>
                  <CardDescription>
                    Drag and drop your document or click to browse
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div
                    className={`border-2 border-dashed rounded-lg p-12 text-center transition-smooth ${
                      dragActive
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/50"
                    }`}
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                  >
                    {uploadedFile ? (
                      <div className="space-y-4">
                        <div className="w-16 h-16 mx-auto bg-primary/10 rounded-lg flex items-center justify-center">
                          <FileText className="w-8 h-8 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{uploadedFile.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {(uploadedFile.size / 1024 / 1024).toFixed(2)} MB
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setUploadedFile(null)}
                        >
                          Remove
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="w-16 h-16 mx-auto bg-primary/10 rounded-lg flex items-center justify-center">
                          <UploadIcon className="w-8 h-8 text-primary" />
                        </div>
                        <div>
                          <p className="text-lg font-medium text-foreground mb-2">
                            Drop your document here
                          </p>
                          <p className="text-muted-foreground mb-4">
                            Supports PDF, DOC, DOCX up to 25MB
                          </p>
                          <Button className="bg-gradient-primary hover:opacity-90 transition-smooth">
                            <label htmlFor="file-upload" className="cursor-pointer">
                              Browse Files
                            </label>
                          </Button>
                          <input
                            id="file-upload"
                            type="file"
                            className="hidden"
                            accept=".pdf,.doc,.docx"
                            onChange={handleFileSelect}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-6 space-y-4">
                    <div>
                      <Label htmlFor="title">Document Title</Label>
                      <Input
                        id="title"
                        placeholder="Enter document title"
                        value={documentTitle}
                        onChange={(e) => setDocumentTitle(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label htmlFor="message">Message to Signers (Optional)</Label>
                      <Textarea
                        id="message"
                        placeholder="Add a personal message..."
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        className="mt-1"
                        rows={3}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Signers Section */}
            <div>
              <Card className="bg-gradient-card shadow-card">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>Add Signers</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={addSigner}
                      className="flex items-center space-x-1"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                    </Button>
                  </CardTitle>
                  <CardDescription>
                    Add people who need to sign this document
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {signers.map((signer, index) => (
                    <div key={index} className="border border-border rounded-lg p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center space-x-2">
                          <Mail className="w-4 h-4 text-primary" />
                          <span className="text-sm font-medium">Signer {index + 1}</span>
                        </div>
                        {signers.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeSigner(index)}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                      <div className="space-y-3">
                        <div>
                          <Label htmlFor={`name-${index}`}>Full Name</Label>
                          <Input
                            id={`name-${index}`}
                            placeholder="Enter full name"
                            value={signer.name}
                            onChange={(e) => updateSigner(index, "name", e.target.value)}
                            className="mt-1"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`email-${index}`}>Email Address</Label>
                          <Input
                            id={`email-${index}`}
                            type="email"
                            placeholder="Enter email address"
                            value={signer.email}
                            onChange={(e) => updateSigner(index, "email", e.target.value)}
                            className="mt-1"
                          />
                        </div>
                      </div>
                    </div>
                  ))}

                  <div className="pt-4">
                    <Button
                      className="w-full bg-gradient-primary hover:opacity-90 transition-smooth shadow-elegant"
                      onClick={handleSendForSignature}
                    >
                      Send for Signature
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Upload;