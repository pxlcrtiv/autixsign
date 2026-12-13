/**
 * Supabase client re-typed with the tables that exist in the database but are
 * missing from the generated types in `src/integrations/supabase/types.ts`.
 *
 * `subscription_plans`, `payment_transactions` (supabase/migrations/20251022020000_create_subscription_tables.sql)
 * and `certificates` (supabase/migrations/20251022010000_create_certificates.sql) were never added to the
 * generated `Database` type, so queries against them do not type-check.
 *
 * This module only re-types the *same* client instance exported by
 * `@/integrations/supabase/client` — the runtime object is identical, so behaviour
 * is unchanged. Once `types.ts` is regenerated against the database, this module
 * can be deleted and the pages can import the client directly again.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as baseSupabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';

// --- public.subscription_plans (migration 20251022020000_create_subscription_tables.sql) ---

type SubscriptionPlanRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  // CHECK (billing_period IN ('monthly', 'annual'))
  billing_period: 'monthly' | 'annual';
  document_limit: number;
  // jsonb column; the application always stores an array of feature strings
  features: string[];
  status: string;
  created_at: string;
  updated_at: string;
};

type SubscriptionPlanInsert = {
  id?: string;
  name: string;
  description?: string | null;
  price: number;
  billing_period: 'monthly' | 'annual';
  document_limit?: number;
  features?: string[] | null;
  status?: string;
  created_at?: string;
  updated_at?: string;
};

// --- public.payment_transactions (same migration) ---

type PaymentTransactionRow = {
  id: string;
  user_id: string;
  subscription_plan_id: string | null;
  amount: number;
  currency: string;
  payment_method: string | null;
  // CHECK (status IN ('pending', 'completed', 'failed', 'refunded'))
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  stripe_payment_intent_id: string | null;
  created_at: string;
  updated_at: string;
};

type PaymentTransactionInsert = {
  id?: string;
  user_id: string;
  subscription_plan_id?: string | null;
  amount: number;
  currency?: string;
  payment_method?: string | null;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  stripe_payment_intent_id?: string | null;
  created_at?: string;
  updated_at?: string;
};

// --- public.certificates (migration 20251022010000_create_certificates.sql) ---

type CertificateRow = {
  id: string;
  signature_id: string | null;
  document_id: string | null;
  certificate_data: Json;
  hash_value: string;
  generated_at: string;
  expires_at: string;
  // CHECK (status IN ('valid', 'revoked', 'expired'))
  status: 'valid' | 'revoked' | 'expired';
};

type CertificateInsert = {
  id?: string;
  signature_id?: string | null;
  document_id?: string | null;
  certificate_data: Json;
  hash_value: string;
  generated_at?: string;
  expires_at: string;
  status?: 'valid' | 'revoked' | 'expired';
};

type Tables = Database['public']['Tables'] & {
  subscription_plans: {
    Row: SubscriptionPlanRow;
    Insert: SubscriptionPlanInsert;
    Update: Partial<SubscriptionPlanInsert>;
    Relationships: [];
  };
  payment_transactions: {
    Row: PaymentTransactionRow;
    Insert: PaymentTransactionInsert;
    Update: Partial<PaymentTransactionInsert>;
    Relationships: [
      {
        foreignKeyName: 'payment_transactions_subscription_plan_id_fkey';
        columns: ['subscription_plan_id'];
        isOneToOne: false;
        referencedRelation: 'subscription_plans';
        referencedColumns: ['id'];
      },
    ];
  };
  certificates: {
    Row: CertificateRow;
    Insert: CertificateInsert;
    Update: Partial<CertificateInsert>;
    Relationships: [
      {
        foreignKeyName: 'certificates_document_id_fkey';
        columns: ['document_id'];
        isOneToOne: false;
        referencedRelation: 'documents';
        referencedColumns: ['id'];
      },
      {
        foreignKeyName: 'certificates_signature_id_fkey';
        columns: ['signature_id'];
        isOneToOne: false;
        referencedRelation: 'signatures';
        referencedColumns: ['id'];
      },
    ];
  };
};

type ExtendedDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Tables'> & {
    Tables: Tables;
  };
};

/**
 * Drop-in replacement for the shared client: identical instance, but typed with
 * the three tables missing from the generated `Database` type.
 */
export const supabase = baseSupabase as unknown as SupabaseClient<ExtendedDatabase>;
