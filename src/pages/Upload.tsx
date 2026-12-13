import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { FileText, Upload as UploadIcon, CheckCircle, AlertCircle, PenTool, ArrowLeft, X, Eye } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { getErrorMessage } from "@/lib/errorHandler";

interface FileWithPreview {
  file: File;
  preview?: string;
  title: string;
  description: string;
}

const Upload = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [files, setFiles] = useState<FileWithPreview[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [userDocCount, setUserDocCount] = useState(0);
  const [userPlan, setUserPlan] = useState<string>('free');

  useEffect(() => {
    if (user) {
      checkUserLimits();
    }
  }, [user]);

  const checkUserLimits = async () => {
    // Only invoked from the effect above, which already checks `user`.
    if (!user) return;

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('subscription_status')
        .eq('user_id', user.id)
        .single();

      const { count } = await supabase
        .from('documents')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id);

      setUserPlan(profile?.subscription_status || 'free');
      setUserDocCount(count || 0);
    } catch (error) {
      console.error('Error checking limits:', error);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    const allowedTypes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    const maxSize = 50 * 1024 * 1024; // 50MB
    
    const validFiles: FileWithPreview[] = [];
    
    for (const file of selectedFiles) {
      if (!allowedTypes.includes(file.type)) {
        setError(`${file.name}: Please select a PDF or Word document`);
        continue;
      }
      
      if (file.size > maxSize) {
        setError(`${file.name}: File size must be less than 50MB`);
        continue;
      }
      
      const fileWithPreview: FileWithPreview = {
        file,
        title: file.name.replace(/\.[^/.]+$/, ""),
        description: '',
      };
      
      // Generate preview for PDF files
      if (file.type === 'application/pdf') {
        const reader = new FileReader();
        reader.onload = (e) => {
          const result = e.target?.result;
          if (typeof result === 'string') {
            fileWithPreview.preview = result;
          }
        };
        reader.readAsDataURL(file);
      }
      
      validFiles.push(fileWithPreview);
    }
    
    if (validFiles.length > 0) {
      setFiles(prev => [...prev, ...validFiles]);
      setError(null);
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const updateFileMetadata = (index: number, field: 'title' | 'description', value: string) => {
    setFiles(prev => prev.map((f, i) => 
      i === index ? { ...f, [field]: value } : f
    ));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0 || !user) return;

    // Check upload limit for free plan
    const maxUploads = userPlan === 'free' ? 2 : 
                      userPlan === 'monthly' ? 100 :
                      userPlan === 'bimonthly' ? 200 : 1500;

    if (userDocCount + files.length > maxUploads) {
      setError(`Upload limit exceeded. Free plan allows ${maxUploads} documents. You have ${userDocCount} documents and are trying to upload ${files.length} more.`);
      return;
    }

    setUploading(true);
    setError(null);
    setUploadProgress(0);

    try {
      const totalFiles = files.length;
      let completedFiles = 0;

      for (const fileData of files) {
        // Upload file to Supabase Storage
        const fileName = `${user.id}/${Date.now()}-${fileData.file.name}`;
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('documents')
          .upload(fileName, fileData.file);

        if (uploadError) {
          throw uploadError;
        }

        // Get public URL (even though bucket is private, we store the path)
        const filePath = uploadData.path;

        // Insert document metadata into database
        const { error: dbError } = await supabase
          .from('documents')
          .insert([
            {
              user_id: user.id,
              title: fileData.title || fileData.file.name,
              file_name: fileData.file.name,
              file_path: filePath,
              file_size: fileData.file.size,
              status: 'draft'
            }
          ]);

        if (dbError) {
          throw dbError;
        }

        completedFiles++;
        setUploadProgress((completedFiles / totalFiles) * 100);
      }

      setSuccess(true);
      setTimeout(() => {
        navigate('/dashboard');
      }, 2000);

    } catch (err) {
      setError(getErrorMessage(err) || 'Failed to upload documents');
    } finally {
      setUploading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-background">
        <header className="bg-gradient-card shadow-card border-b border-border">
          <div className="container mx-auto px-4 py-4 flex items-center">
            <Link to="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
                <PenTool className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold text-foreground">AutoSign</span>
            </Link>
          </div>
        </header>

        <div className="container mx-auto px-4 py-16">
          <div className="max-w-md mx-auto text-center">
            <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-2xl font-bold text-foreground mb-2">Upload Successful!</h1>
            <p className="text-muted-foreground mb-6">
              Your {files.length > 1 ? 'documents have' : 'document has'} been uploaded successfully. You'll be redirected to your dashboard shortly.
            </p>
            <Button asChild className="bg-gradient-primary hover:opacity-90 transition-smooth">
              <Link to="/dashboard">Go to Dashboard</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-gradient-card shadow-card border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center space-x-2">
            <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
              <PenTool className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold text-foreground">AutoSign</span>
          </Link>
          <Button variant="outline" asChild>
            <Link to="/dashboard">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </Link>
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-2xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground mb-2">Upload Document</h1>
            <p className="text-muted-foreground">
              Upload a document to prepare it for digital signatures
            </p>
          </div>

          <Card className="bg-gradient-card shadow-card">
            <CardHeader>
              <CardTitle>Document Details</CardTitle>
              <CardDescription>
                Provide information about the document you want to upload
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* File Upload */}
                <div className="space-y-2">
                  <Label htmlFor="file">Document Files</Label>
                  <div className="border-2 border-dashed border-border rounded-lg p-8 text-center">
                    <UploadIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">
                        Drag and drop your files here, or click to browse
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Supports PDF, DOC, DOCX files up to 50MB each
                      </p>
                    </div>
                    <Input
                      id="file"
                      type="file"
                      onChange={handleFileChange}
                      accept=".pdf,.doc,.docx"
                      className="sr-only"
                      disabled={uploading}
                      multiple
                    />
                    <Label
                      htmlFor="file"
                      className="inline-flex items-center justify-center px-4 py-2 bg-primary text-primary-foreground rounded-md cursor-pointer hover:bg-primary/90 transition-smooth mt-4"
                    >
                      Choose Files
                    </Label>
                  </div>
                </div>

                {/* File List with Metadata */}
                {files.length > 0 && (
                  <div className="space-y-4">
                    <Label>Selected Files ({files.length})</Label>
                    {files.map((fileData, index) => (
                      <Card key={index} className="p-4">
                        <div className="space-y-4">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center space-x-3 flex-1">
                              <FileText className="w-8 h-8 text-primary flex-shrink-0" />
                              <div className="flex-1 min-w-0">
                                <p className="font-medium text-foreground truncate">{fileData.file.name}</p>
                                <p className="text-sm text-muted-foreground">
                                  {(fileData.file.size / 1024 / 1024).toFixed(2)} MB
                                </p>
                              </div>
                            </div>
                            <div className="flex space-x-2">
                              {fileData.preview && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => window.open(fileData.preview, '_blank')}
                                  disabled={uploading}
                                >
                                  <Eye className="w-4 h-4" />
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => removeFile(index)}
                                disabled={uploading}
                              >
                                <X className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                          
                          <div className="space-y-3">
                            <div>
                              <Label htmlFor={`title-${index}`}>Title</Label>
                              <Input
                                id={`title-${index}`}
                                value={fileData.title}
                                onChange={(e) => updateFileMetadata(index, 'title', e.target.value)}
                                placeholder="Enter document title"
                                disabled={uploading}
                              />
                            </div>
                            <div>
                              <Label htmlFor={`description-${index}`}>Description (Optional)</Label>
                              <Textarea
                                id={`description-${index}`}
                                value={fileData.description}
                                onChange={(e) => updateFileMetadata(index, 'description', e.target.value)}
                                placeholder="Add a description"
                                rows={2}
                                disabled={uploading}
                              />
                            </div>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}

                {/* Upload Progress */}
                {uploading && (
                  <div className="space-y-2">
                    <Label>Upload Progress</Label>
                    <Progress value={uploadProgress} className="h-2" />
                    <p className="text-sm text-muted-foreground">
                      Uploading... {uploadProgress}%
                    </p>
                  </div>
                )}

                {/* Error Message */}
                {error && (
                  <Alert className="border-red-200 bg-red-50">
                    <AlertCircle className="h-4 w-4 text-red-600" />
                    <AlertDescription className="text-red-800">
                      {error}
                    </AlertDescription>
                  </Alert>
                )}

                {/* Submit Button */}
                <div className="flex justify-end space-x-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/dashboard')}
                    disabled={uploading}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-gradient-primary hover:opacity-90 transition-smooth"
                    disabled={files.length === 0 || uploading}
                  >
                    {uploading ? 'Uploading...' : `Upload ${files.length} ${files.length === 1 ? 'Document' : 'Documents'}`}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Upload;