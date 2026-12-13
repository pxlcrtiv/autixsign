// Enhanced Certificate Generation Module
// This module extends the existing certificate functionality with additional verification features

import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.80.0';

/** JSON-serializable certificate payload stored in certificates.certificate_data */
export type CertificatePayload = Record<string, unknown>;

/** Result returned when generating an enhanced signature certificate */

/** Result returned when generating an enhanced document certificate */

/** Result returned by certificate verification endpoints */
export interface CertificateVerificationResult {
  success: boolean;
  isValid: boolean;
  reason?: string;
  certificate?: CertificatePayload;
  verificationLevel: string;
  details?: Record<string, unknown>;
  verifiedAt?: string;
  verificationChain?: string;
  expiresAt?: string;
  version?: string;
}

/** Row shape used when reading from the signatures table */
interface SignatureRow {
  id: string;
  signer_name: string;
  signer_email: string;
  signed_at: string;
  signature_type: string;
}

/** Row shape used when reading from the signature_recipients table */
interface RecipientRow {
  email: string;
  ip_address: string | null;
  status: string;
}

/** Signer information rendered on the certificate PDF */
interface CertificatePdfSigner {
  name: string;
  email: string;
  signedAt: string;
  ipAddress: string;
}

/** Data required to render the certificate PDF */
interface CertificatePdfData {
  documentTitle: string;
  documentFileName: string;
  signers: CertificatePdfSigner[];
  verification: {
    merkleRoot: string;
    timestampHash: string;
  };
  certificateId: string;
  generatedAt: string;
}

/** Certificate data required for merkle root verification */
interface CertificateVerificationInput {
  type: string;
  verification: {
    merkleRoot: string;
    immutableTimestamp?: string;
    timestampHash?: string;
  };
}

/** Entry of the certificate signing chain */
interface CertificateChainEntry {
  signatureId: string;
  signerEmail: string;
  signedAt: string;
  position: number;
  totalSignatures: number;
}

// Create a Supabase client
const createSupabaseClient = () => {
  return createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
};

/**
 * EnhancedCertificate class provides advanced certificate generation with
 * additional verification features, blockchain-inspired timestamping,
 * and improved security measures
 */
export class EnhancedCertificate {
  private supabase: ReturnType<typeof createSupabaseClient>;
  private readonly certificateVersion = '2.0';
  private readonly algorithm = 'sha256';
  private readonly signatureAlgorithm = 'RSA-SHA256';

  constructor() {
    this.supabase = createSupabaseClient();
  }

  /**
   * Generate a secure random nonce for certificate verification
   * @returns A cryptographically secure random nonce
   */
  private generateNonce(): string {
    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Create a merkle tree root hash for multiple data points
   * @param dataArray Array of data strings to create merkle root from
   * @returns Merkle root hash
   */
  private createMerkleRoot(dataArray: string[]): string {
    if (dataArray.length === 0) {
      return '';
    }

    if (dataArray.length === 1) {
      return this.hashData(dataArray[0]);
    }

    const hashes = dataArray.map(data => this.hashData(data));
    const newHashes: string[] = [];

    for (let i = 0; i < hashes.length; i += 2) {
      const left = hashes[i];
      const right = i + 1 < hashes.length ? hashes[i + 1] : hashes[i];
      newHashes.push(this.hashData(left + right));
    }

    return this.createMerkleRoot(newHashes);
  }

  /**
   * Hash data using configured algorithm
   * @param data Data to hash
   * @returns Hashed data as hex string
   */
  private hashData(data: string): string {
    return crypto.createHash(this.algorithm)
      .update(data)
      .digest('hex');
  }

  /**
   * Generate a blockchain-inspired immutable timestamp
   * @param data Data to timestamp
   * @returns Timestamp object with proof
> {
    const now = new Date();
    const timestamp = now.toISOString();
    const nonce = this.generateNonce();
    
    // Combine data, timestamp, and nonce for timestamp hash
    const combinedData = `${data}::${timestamp}::${nonce}`;
    const hash = this.hashData(combinedData);
    
    // Store timestamp proof in legal_timestamps table
    const { data: timestampRecord, error } = await this.supabase
      .from('legal_timestamps')
      .insert({
        timestamp,
        hash_value: hash,
        proof: JSON.stringify({ nonce, dataHash: this.hashData(data) }),
        created_at: timestamp
      })
      .select()
      .single();
    
    if (error) {
      throw new Error(`Failed to store timestamp: ${error.message}`);
    }
    
    return {
      timestamp,
      hash,
      proof: timestampRecord.proof
    };
  }

  /**
   * Generate a PDF certificate from certificate data
   * @param certificateData The data for the certificate
   * @returns PDF bytes
   */
  private async _generatePdfCertificate(certificateData: CertificatePdfData): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([600, 800]);
    const { width, height } = page.getSize();
    const font = await pdfDoc.embedFont('Helvetica');
    const boldFont = await pdfDoc.embedFont('Helvetica-Bold');

    // Header
    page.drawText('Certificate of Completion', {
      x: 50,
      y: height - 50,
      font: boldFont,
      size: 24,
      color: rgb(0.05, 0.59, 0.36),
    });

    // Document Details
    let yPosition = height - 100;
    page.drawText('Document Details', { x: 50, y: yPosition, font: boldFont, size: 16 });
    yPosition -= 20;
    page.drawText(`Title: ${certificateData.documentTitle}`, { x: 50, y: yPosition, font, size: 12 });
    yPosition -= 20;
    page.drawText(`File Name: ${certificateData.documentFileName}`, { x: 50, y: yPosition, font, size: 12 });

    // Signers
    yPosition -= 40;
    page.drawText('Signers', { x: 50, y: yPosition, font: boldFont, size: 16 });
    yPosition -= 20;
    for (const signer of certificateData.signers) {
      page.drawText(`- ${signer.name} (${signer.email})`, { x: 50, y: yPosition, font, size: 12 });
      yPosition -= 15;
      page.drawText(`  Signed At: ${new Date(signer.signedAt).toLocaleString()}`, { x: 60, y: yPosition, font, size: 10 });
      yPosition -= 15;
      page.drawText(`  IP Address: ${signer.ipAddress}`, { x: 60, y: yPosition, font, size: 10 });
      yPosition -= 20;
    }

    // Verification
    yPosition -= 20;
    page.drawText('Verification', { x: 50, y: yPosition, font: boldFont, size: 16 });
    yPosition -= 20;
    page.drawText(`Merkle Root: ${certificateData.verification.merkleRoot}`, { x: 50, y: yPosition, font, size: 10 });
    yPosition -= 15;
    page.drawText(`Timestamp Hash: ${certificateData.verification.timestampHash}`, { x: 50, y: yPosition, font, size: 10 });

    // Footer
    page.drawText(`Certificate ID: ${certificateData.certificateId}`, { x: 50, y: 50, font, size: 8 });
    page.drawText(`Generated At: ${new Date(certificateData.generatedAt).toLocaleString()}`, { x: 50, y: 40, font, size: 8 });

    return pdfDoc.save();
  }

  /**
   * Generate enhanced certificate for a signature with additional verification features
   * @param signatureId ID of the signature
   * @returns Enhanced certificate data
  /**
   * Generate enhanced certificate for a document with all signatures
   * @param documentId ID of the document
   * @returns Enhanced document certificate data
  /**
   * Enhanced verification for certificates with blockchain-style verification
   * @param certificateId ID of the certificate to verify
   * @returns Verification result with detailed information
   */
  async verifyEnhancedCertificate(certificateId: string): Promise<CertificateVerificationResult> {
    // Get certificate from database
    const { data: certificate, error: certificateError } = await this.supabase
      .from('certificates')
      .select('*')
      .eq('id', certificateId)
      .single();

    if (certificateError || !certificate) {
      throw new Error('Certificate not found');
    }

    // Check if certificate is valid
    if (certificate.status !== 'valid') {
      return {
        success: false,
        isValid: false,
        reason: `Certificate is ${certificate.status}`,
        certificate: certificate.certificate_data,
        verificationLevel: 'basic'
      };
    }

    // Check if certificate is expired
    const now = new Date();
    const expiresAt = new Date(certificate.expires_at);
    if (now > expiresAt) {
      // Update certificate status to expired
      await this.supabase
        .from('certificates')
        .update({ status: 'expired' })
        .eq('id', certificateId);

      return {
        success: false,
        isValid: false,
        reason: 'Certificate has expired',
        certificate: certificate.certificate_data,
        verificationLevel: 'basic'
      };
    }

    // Verify certificate hash
    const calculatedHash = this.hashData(JSON.stringify(certificate.certificate_data));
    const hashMatch = calculatedHash === certificate.hash_value;

    if (!hashMatch) {
      return {
        success: false,
        isValid: false,
        reason: 'Certificate hash verification failed',
        certificate: certificate.certificate_data,
        verificationLevel: 'medium',
        details: {
          expectedHash: certificate.hash_value,
          calculatedHash
        }
      };
    }

    // Enhanced verification for merkle root if available
    if (certificate.certificate_data.verification?.merkleRoot) {
      const merkleVerification = await this.verifyMerkleRoot(
        certificate.certificate_data,
        certificate.signature_id || certificate.document_id
      );

      if (!merkleVerification.isValid) {
        return {
          success: false,
          isValid: false,
          reason: 'Merkle root verification failed',
          certificate: certificate.certificate_data,
          verificationLevel: 'high',
          details: merkleVerification.details
        };
      }
    }

    // Verify immutable timestamp if available
    if (certificate.certificate_data.verification?.immutableTimestamp) {
      const timestampVerification = await this.verifyImmutableTimestamp(
        certificate.certificate_data.verification.immutableTimestamp,
        certificate.certificate_data.verification.timestampHash,
        certificate.proof
      );

      if (!timestampVerification.isValid) {
        return {
          success: false,
          isValid: false,
          reason: 'Immutable timestamp verification failed',
          certificate: certificate.certificate_data,
          verificationLevel: 'highest',
          details: timestampVerification.details
        };
      }
    }

    // If it's a signature certificate, verify the signature is still valid
    if (certificate.signature_id) {
      const { data: signature } = await this.supabase
        .from('signatures')
        .select('status')
        .eq('id', certificate.signature_id)
        .single();

      if (!signature || signature.status !== 'completed') {
        return {
          success: false,
          isValid: false,
          reason: 'Associated signature is not valid',
          certificate: certificate.certificate_data,
          verificationLevel: 'high'
        };
      }
    }

    // If it's a document certificate, verify the document request is still valid
    if (certificate.document_id) {
      const { data: request } = await this.supabase
        .from('signature_requests')
        .select('status')
        .eq('document_id', certificate.document_id)
        .single();

      if (!request || request.status === 'voided') {
        return {
          success: false,
          isValid: false,
          reason: 'Associated document request is not valid',
          certificate: certificate.certificate_data,
          verificationLevel: 'high'
        };
      }
    }

    // Record verification event
    await this.createAuditLog('certificate_verified', {
      certificateId,
      type: certificate.type,
      verificationLevel: certificate.certificate_data.securityFeatures?.hasProofChain ? 'enhanced' : 'standard'
    });

    return {
      success: true,
      isValid: true,
      certificate: certificate.certificate_data,
      verifiedAt: now.toISOString(),
      verificationLevel: 'highest',
      verificationChain: certificate.certificate_data.securityFeatures?.hasProofChain ? 'complete' : 'partial',
      expiresAt: certificate.expires_at
    };
  }

  /**
   * Verify merkle root against actual data
   * @param certificateData Certificate data containing merkle root
   * @param entityId ID of signature or document
   * @returns Verification result
   */
  private async verifyMerkleRoot(certificateData: CertificateVerificationInput, entityId: string): Promise<{
    isValid: boolean;
    details?: Record<string, unknown>;
  }> {
    try {
      let merkleData: string[] = [];
      
      if (certificateData.type === 'signature_certificate') {
        // Get signature data for verification
        const { data: signature } = await this.supabase
          .from('signatures')
          .select('*, documents(*), signature_requests(*)')
          .eq('id', entityId)
          .single();
        
        if (!signature) {
          return { isValid: false, details: { reason: 'Signature not found' } };
        }
        
        // Get recipient data
        const { data: recipient } = await this.supabase
          .from('signature_recipients')
          .select('*')
          .eq('email', signature.signer_email)
          .eq('signature_request_id', signature.signature_requests.id)
          .single();
        
        merkleData = [
          signature.id,
          signature.document_id,
          signature.signer_email,
          signature.signed_at,
          recipient?.ip_address || 'unknown',
          signature.signature_requests.id
        ];
      } else if (certificateData.type === 'document_certificate') {
        // Get document data for verification
        const { data: document } = await this.supabase
          .from('documents')
          .select('*, signature_requests(*)')
          .eq('id', entityId)
          .single();
        
        if (!document || !document.signature_requests) {
          return { isValid: false, details: { reason: 'Document or request not found' } };
        }
        
        // Get all signatures for the document
        const { data: signatures } = await this.supabase
          .from('signatures')
          .select('*')
          .eq('document_id', entityId)
          .eq('status', 'completed');
        
        if (!signatures || signatures.length === 0) {
          return { isValid: false, details: { reason: 'No signatures found' } };
        }
        
        // Collect data for merkle tree
        merkleData = [
          document.id,
          document.title,
          document.signature_requests.id
        ];
        
        signatures.forEach((sig: SignatureRow) => {
          merkleData.push(sig.id);
          merkleData.push(sig.signer_email);
          merkleData.push(sig.signed_at);
        });
      }
      
      // Recreate merkle root
      const recalculatedMerkleRoot = this.createMerkleRoot(merkleData);
      const originalMerkleRoot = certificateData.verification.merkleRoot;
      
      return {
        isValid: recalculatedMerkleRoot === originalMerkleRoot,
        details: {
          recalculatedMerkleRoot,
          originalMerkleRoot
        }
      };
    } catch (error) {
      console.error('Merkle root verification error:', error);
      return { isValid: false, details: { error: error.message } };
    }
  }

  /**
   * Verify immutable timestamp against legal_timestamps table
   * @param timestamp Timestamp to verify
   * @param timestampHash Expected hash
   * @param proof Proof data
   * @returns Verification result
   */
  private async verifyImmutableTimestamp(timestamp: string, timestampHash: string, proof: string): Promise<{
    isValid: boolean;
    details?: Record<string, unknown>;
  }> {
    try {
      // Find the timestamp record
      const { data: timestampRecord } = await this.supabase
        .from('legal_timestamps')
        .select('*')
        .eq('timestamp', timestamp)
        .eq('hash_value', timestampHash)
        .single();
      
      if (!timestampRecord || timestampRecord.proof !== proof) {
        return { isValid: false, details: { reason: 'Timestamp record not found or proof mismatch' } };
      }
      
      // Parse proof data
      const proofData = JSON.parse(proof);
      
      // Verify proof data structure
      if (!proofData.nonce || !proofData.dataHash) {
        return { isValid: false, details: { reason: 'Invalid proof data structure' } };
      }
      
      // Verify timestamp is in the past
      const timestampDate = new Date(timestamp);
      const now = new Date();
      
      if (timestampDate > now) {
        return { isValid: false, details: { reason: 'Timestamp is in the future' } };
      }
      
      return { isValid: true, details: { timestampRecord } };
    } catch (error) {
      console.error('Immutable timestamp verification error:', error);
      return { isValid: false, details: { error: error.message } };
    }
  }

  /**
   * Generate certificate chain for enhanced verification
   * @param signatures Array of signatures
   * @returns Certificate chain data
   */
  private generateCertificateChain(signatures: SignatureRow[]): CertificateChainEntry[] {
    const chain: CertificateChainEntry[] = [];
    
    // Create chain based on signing order
    signatures.sort((a, b) => new Date(a.signed_at).getTime() - new Date(b.signed_at).getTime())
      .forEach((sig, index) => {
        chain.push({
          signatureId: sig.id,
          signerEmail: sig.signer_email,
          signedAt: sig.signed_at,
          position: index + 1,
          totalSignatures: signatures.length
        });
      });
    
    return chain;
  }

  /**
   * Calculate expiration date for certificates
   * @param years Number of years until expiration
   * @returns ISO string of expiration date
   */
  private calculateExpirationDate(years = 10): string {
    const now = new Date();
    now.setFullYear(now.getFullYear() + years);
    return now.toISOString();
  }

  /**
   * Create audit log entry
   * @param action Action performed
   * @param details Additional details
   */
  private async createAuditLog(action: string, details: Record<string, unknown>): Promise<void> {
    await this.supabase
      .from('audit_logs')
      .insert({
        action,
        details: JSON.stringify(details),
        created_at: new Date().toISOString()
      })
      .catch(err => {
        console.error('Failed to create audit log:', err);
        // Continue execution even if audit logging fails
      });
  }
}