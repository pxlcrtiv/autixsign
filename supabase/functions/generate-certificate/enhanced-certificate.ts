// Enhanced Certificate Generation Module
// This module extends the existing certificate functionality with additional verification features

import * as crypto from 'https://deno.land/std@0.168.0/node/crypto.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

/** JSON-serializable certificate payload stored in certificates.certificate_data */
export type CertificatePayload = Record<string, unknown>;

/** Result returned when generating an enhanced signature certificate */
export interface EnhancedCertificateResult {
  success: boolean;
  certificateId: string;
  certificate: CertificatePayload;
  hash: string;
  verificationUrl: string;
}

/** Result returned when generating an enhanced document certificate */
export interface EnhancedDocumentCertificateResult extends EnhancedCertificateResult {
  totalSigners: number;
}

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
   */
  private async generateImmutableTimestamp(data: string): Promise<{
    timestamp: string;
    hash: string;
    proof: string;
  }> {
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
   */
  async generateEnhancedSignatureCertificate(signatureId: string): Promise<EnhancedCertificateResult> {
    // Get signature data with related information
    const { data: signature, error: signatureError } = await this.supabase
      .from('signatures')
      .select('*, documents(*), signature_requests(*), signature_verifications(*)')
      .eq('id', signatureId)
      .single();

    if (signatureError || !signature) {
      throw new Error('Signature not found');
    }

    // Get recipient data
    const { data: recipient } = await this.supabase
      .from('signature_recipients')
      .select('*')
      .eq('email', signature.signer_email)
      .eq('signature_request_id', signature.signature_requests.id)
      .single();

    if (!recipient) {
      throw new Error('Recipient not found');
    }

    // Collect all relevant data for merkle tree
    const merkleData = [
      signature.id,
      signature.document_id,
      signature.signer_email,
      signature.signed_at,
      recipient.ip_address || 'unknown',
      signature.signature_requests.id
    ];

    // Create merkle root for enhanced verification
    const merkleRoot = this.createMerkleRoot(merkleData);

    // Generate immutable timestamp
    const immutableTimestamp = await this.generateImmutableTimestamp(
      `${merkleRoot}::${signature.id}`
    );

    // Generate QR code data (simplified representation)
    const qrCodeData = {
      id: signature.id,
      type: 'signature_certificate',
      version: this.certificateVersion,
      url: `${Deno.env.get('SITE_URL')}/verify/certificate/${signature.id}`,
      timestamp: immutableTimestamp.timestamp
    };

    // Create enhanced certificate data
    const certificateData = {
      type: 'signature_certificate',
      version: this.certificateVersion,
      certificateId: crypto.randomUUID(),
      signatureId: signature.id,
      documentId: signature.document_id,
      documentTitle: signature.documents.title,
      documentFileName: signature.documents.file_name,
      signer: {
        name: signature.signer_name,
        email: signature.signer_email,
        ipAddress: recipient.ip_address || 'unknown',
        userAgent: recipient.user_agent || 'unknown',
        location: recipient.location_data ? (() => {
          try {
            return typeof recipient.location_data === 'string' 
              ? JSON.parse(recipient.location_data) 
              : recipient.location_data;
          } catch (e) {
            console.error('Error parsing location_data:', e);
            return null;
          }
        })() : null
      },
      signatureDetails: {
        signedAt: signature.signed_at,
        status: signature.status,
        signatureType: signature.signature_type,
        signatureMethod: signature.signature_method
      },
      requestDetails: {
        requestId: signature.signature_requests.id,
        senderName: signature.signature_requests.sender_name || 'Unknown',
        senderEmail: signature.signature_requests.sender_email || 'Unknown',
        requestedAt: signature.signature_requests.created_at,
        expiryDate: signature.signature_requests.expires_at
      },
      verification: {
        hash: signature.signature_verifications?.signature_hash,
        documentHash: signature.signature_verifications?.document_hash,
        merkleRoot,
        nonce: this.generateNonce(),
        immutableTimestamp: immutableTimestamp.timestamp,
        timestampHash: immutableTimestamp.hash
      },
      securityFeatures: {
        hasProofChain: true,
        immutableRecord: true,
        verificationUrl: `${Deno.env.get('SITE_URL')}/verify/certificate/${signature.id}`,
        qrCodeData: Buffer.from(JSON.stringify(qrCodeData)).toString('base64')
      },
      generatedAt: new Date().toISOString(),
      expiresAt: this.calculateExpirationDate(10), // 10 years expiry
      metadata: {
        platform: 'AutoSign',
        environment: Deno.env.get('NODE_ENV') || 'production',
        certificateType: 'enhanced'
      },
      proof: immutableTimestamp.proof
    };

    // Generate and upload PDF certificate
    const pdfBytes = await this._generatePdfCertificate(certificateData);
    const pdfPath = `certificates/${certificateData.certificateId}.pdf`;
    const { data: pdfUploadData, error: pdfUploadError } = await this.supabase.storage
      .from('certificate-pdfs')
      .upload(pdfPath, pdfBytes, { contentType: 'application/pdf', upsert: true });

    if (pdfUploadError) {
      throw new Error(`Failed to upload PDF certificate: ${pdfUploadError.message}`);
    }
    
    const { data: { publicUrl } } = this.supabase.storage.from('certificate-pdfs').getPublicUrl(pdfPath);
    certificateData.securityFeatures.certificatePdfUrl = publicUrl;


    // Create a cryptographic hash of the certificate data
    const hash = this.hashData(JSON.stringify(certificateData));

    // Store certificate in database
    const { data, error } = await this.supabase
      .from('certificates')
      .insert({
        signature_id: signatureId,
        certificate_data: certificateData,
        hash_value: hash,
        generated_at: certificateData.generatedAt,
        expires_at: certificateData.expiresAt,
        status: 'valid',
        type: 'enhanced'
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    // Create audit log entry
    await this.createAuditLog('certificate_generated', {
      certificateId: data.id,
      signatureId,
      type: 'enhanced_signature_certificate',
      userId: signature.signature_requests.sender_id
    });

    return {
      success: true,
      certificateId: data.id,
      certificate: certificateData,
      hash: data.hash_value,
      verificationUrl: certificateData.securityFeatures.verificationUrl
    };
  }

  /**
   * Generate enhanced certificate for a document with all signatures
   * @param documentId ID of the document
   * @returns Enhanced document certificate data
   */
  async generateEnhancedDocumentCertificate(documentId: string): Promise<EnhancedDocumentCertificateResult> {
    // Get document data
    const { data: document, error: documentError } = await this.supabase
      .from('documents')
      .select('*, signature_requests(*), signature_verifications(*)')
      .eq('id', documentId)
      .single();

    if (documentError || !document) {
      throw new Error('Document not found');
    }

    if (!document.signature_requests) {
      throw new Error('No signature request associated with this document');
    }

    // Get all signatures for the document
    const { data: signatures } = await this.supabase
      .from('signatures')
      .select('*')
      .eq('document_id', documentId)
      .eq('status', 'completed');

    if (!signatures || signatures.length === 0) {
      throw new Error('No completed signatures found for this document');
    }

    // Get all recipients for the signature request
    const { data: recipients } = await this.supabase
      .from('signature_recipients')
      .select('*')
      .eq('signature_request_id', document.signature_requests.id);

    // Collect all signatures and recipient data for merkle tree
    const merkleData: string[] = [
      document.id,
      document.title,
      document.signature_requests.id
    ];

    // Add each signature's critical data to merkle tree
    signatures.forEach(sig => {
      merkleData.push(sig.id);
      merkleData.push(sig.signer_email);
      merkleData.push(sig.signed_at);
    });

    // Create merkle root for enhanced document verification
    const merkleRoot = this.createMerkleRoot(merkleData);

    // Generate immutable timestamp
    const immutableTimestamp = await this.generateImmutableTimestamp(
      `${merkleRoot}::${document.id}`
    );

    // Generate QR code data (simplified representation)
    const qrCodeData = {
      id: document.id,
      type: 'document_certificate',
      version: this.certificateVersion,
      url: `${Deno.env.get('SITE_URL')}/verify/document/${document.id}`,
      timestamp: immutableTimestamp.timestamp,
      signersCount: signatures.length
    };

    // Create enhanced certificate data
    const certificateData = {
      type: 'document_certificate',
      version: this.certificateVersion,
      certificateId: crypto.randomUUID(),
      documentId: document.id,
      documentTitle: document.title,
      documentFileName: document.file_name,
      documentDetails: {
        fileSize: document.file_size,
        fileType: document.file_type,
        uploadedAt: document.created_at,
        documentHash: document.signature_verifications?.document_hash
      },
      signatureRequest: {
        requestId: document.signature_requests.id,
        title: document.signature_requests.title,
        senderName: document.signature_requests.sender_name || 'Unknown',
        senderEmail: document.signature_requests.sender_email || 'Unknown',
        requestedAt: document.signature_requests.created_at,
        completedAt: document.signature_requests.completed_at,
        status: document.signature_requests.status
      },
      signers: signatures.map((sig: SignatureRow) => ({
        id: sig.id,
        name: sig.signer_name,
        email: sig.signer_email,
        signedAt: sig.signed_at,
        signatureType: sig.signature_type,
        ipAddress: recipients?.find((r: RecipientRow) => r.email === sig.signer_email)?.ip_address || 'unknown',
        recipientStatus: recipients?.find((r: RecipientRow) => r.email === sig.signer_email)?.status
      })),
      verification: {
        merkleRoot,
        documentHash: document.signature_verifications?.document_hash,
        nonce: this.generateNonce(),
        immutableTimestamp: immutableTimestamp.timestamp,
        timestampHash: immutableTimestamp.hash
      },
      securityFeatures: {
        hasProofChain: true,
        immutableRecord: true,
        verificationUrl: `${Deno.env.get('SITE_URL')}/verify/document/${document.id}`,
        qrCodeData: Buffer.from(JSON.stringify(qrCodeData)).toString('base64'),
        certificateChain: this.generateCertificateChain(signatures)
      },
      generatedAt: new Date().toISOString(),
      expiresAt: this.calculateExpirationDate(10), // 10 years expiry
      metadata: {
        platform: 'AutoSign',
        environment: Deno.env.get('NODE_ENV') || 'production',
        totalSigners: signatures.length,
        certificateType: 'enhanced'
      },
      proof: immutableTimestamp.proof
    };

    // Generate and upload PDF certificate
    const pdfBytes = await this._generatePdfCertificate(certificateData);
    const pdfPath = `certificates/${certificateData.certificateId}.pdf`;
    const { data: pdfUploadData, error: pdfUploadError } = await this.supabase.storage
      .from('certificate-pdfs')
      .upload(pdfPath, pdfBytes, { contentType: 'application/pdf', upsert: true });

    if (pdfUploadError) {
      throw new Error(`Failed to upload PDF certificate: ${pdfUploadError.message}`);
    }
    
    const { data: { publicUrl } } = this.supabase.storage.from('certificate-pdfs').getPublicUrl(pdfPath);
    certificateData.securityFeatures.certificatePdfUrl = publicUrl;

    // Create a cryptographic hash of the certificate data
    const hash = this.hashData(JSON.stringify(certificateData));

    // Store certificate in database
    const { data, error } = await this.supabase
      .from('certificates')
      .insert({
        document_id: documentId,
        certificate_data: certificateData,
        hash_value: hash,
        generated_at: certificateData.generatedAt,
        expires_at: certificateData.expiresAt,
        status: 'valid',
        type: 'enhanced'
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    // Create audit log entry
    await this.createAuditLog('certificate_generated', {
      certificateId: data.id,
      documentId,
      type: 'enhanced_document_certificate',
      userId: document.signature_requests.sender_id,
      totalSigners: signatures.length
    });

    return {
      success: true,
      certificateId: data.id,
      certificate: certificateData,
      hash: data.hash_value,
      verificationUrl: certificateData.securityFeatures.verificationUrl,
      totalSigners: signatures.length
    };
  }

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