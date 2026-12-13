// Comprehensive type definitions for AutoSign application

// User-related types
export interface User {
  id: string;
  email: string;
  full_name?: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  user_id: string;
  full_name: string;
  avatar_url?: string;
  role: 'user' | 'admin';
  created_at: string;
  updated_at: string;
}

// Document-related types
/** Mirrors the documents.status CHECK constraint in the schema. */
export type DocumentStatus = 'draft' | 'sent' | 'signed' | 'completed' | 'cancelled';

export interface Document {
  id: string;
  user_id: string;
  title: string;
  file_name: string;
  file_path: string;
  file_size: number;
  file_type: string;
  status: DocumentStatus;
  pages_count?: number;
  created_at: string;
  updated_at: string;
  signed_url?: string;
}

// Signature request types
export interface SignatureRequest {
  id: string;
  user_id: string;
  document_id: string;
  title: string;
  message?: string;
  status: 'pending' | 'completed' | 'declined' | 'expired' | 'voided';
  expires_at: string;
  created_at: string;
  completed_at?: string;
  sender_name?: string;
  sender_email?: string;
  completed_recipients_count: number;
  total_recipients_count: number;
}

export interface SignatureRecipient {
  id: string;
  signature_request_id: string;
  email: string;
  name: string;
  role: 'signer' | 'approver' | 'cc';
  status: 'pending' | 'viewed' | 'signed' | 'declined' | 'completed';
  signed_at?: string;
  viewed_at?: string;
  created_at: string;
  updated_at: string;
  signing_order?: number;
}

export interface Signature {
  id: string;
  signature_request_id: string;
  document_id: string;
  signer_email: string;
  signer_name: string;
  signature_data: string; // Base64 encoded signature image
  signature_type: 'drawn' | 'typed' | 'uploaded';
  signed_at: string;
  ip_address?: string;
  user_agent?: string;
  status: 'pending' | 'completed';
  created_at: string;
  updated_at: string;
}

// Template types
export interface DocumentTemplate {
  id: string;
  user_id: string;
  title: string;
  description?: string;
  document_id: string; // Reference to a document used as template
  created_at: string;
  updated_at: string;
  is_active: boolean;
}

// Audit log types
export interface AuditLog {
  id: string;
  signature_request_id: string;
  user_id?: string;
  action: string; // 'request_sent', 'document_viewed', 'document_signed', etc.
  entity_type: 'signature_request' | 'signature' | 'document' | 'recipient' | 'user';
  entity_id: string;
  details: Record<string, unknown>;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
}

// Certificate types
export interface Certificate {
  id: string;
  signature_id?: string;
  document_id?: string;
  certificate_data: string; // The certificate content
  hash_value: string;
  generated_at: string;
  expires_at: string;
  status: 'valid' | 'expired' | 'revoked';
  type: 'standard' | 'enhanced';
}

// API response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// Form data types
export interface SignatureRequestFormData {
  documentId: string;
  title: string;
  message?: string;
  recipients: Array<{
    email: string;
    name: string;
    role: 'signer' | 'approver' | 'cc';
  }>;
  expiresAt: string;
}

// Notification types
export interface Notification {
  id: string;
  user_id: string;
  type: 'signature_request' | 'document_signed' | 'reminder' | 'system';
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  metadata?: Record<string, unknown>;
}

// UI component types
export interface SelectOption {
  value: string;
  label: string;
}

export interface FileUploadProgress {
  fileName: string;
  progress: number;
  status: 'uploading' | 'completed' | 'error';
  error?: string;
}

// Configuration types
export interface AppConfig {
  appVersion: string;
  environment: 'development' | 'staging' | 'production';
  features: {
    enableAnalytics: boolean;
    enableRateLimiting: boolean;
    enableEmailNotifications: boolean;
    enableAuditLogging: boolean;
  };
}

// Error types
export interface AppError {
  code: string;
  message: string;
  details?: unknown;
  timestamp: string;
}

// Theme types
export interface Theme {
  mode: 'light' | 'dark' | 'system';
  primaryColor: string;
  secondaryColor: string;
  borderRadius: string;
}

// Common utility types
export type Maybe<T> = T | null | undefined;

export type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface SortConfig {
  field: string;
  direction: 'asc' | 'desc';
}

// Form validation error types
export interface FormErrors {
  [key: string]: string | FormErrors;
}

// Action types for use in Redux-like patterns (if needed)
export interface AppAction<T = unknown> {
  type: string;
  payload?: T;
  meta?: unknown;
}

// State types
export interface AppState {
  user: User | null;
  theme: Theme;
  notifications: Notification[];
  appConfig: AppConfig;
}