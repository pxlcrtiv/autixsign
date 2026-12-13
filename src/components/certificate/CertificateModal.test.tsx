import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CertificateModal, type CertificateModalController } from './CertificateModal';

// Ticket #39 item 3: the dashboard (79 lines) and admin (124 lines)
// certificate modals shared ~60% of their markup. This pins the extracted
// component's contract: identical core fields for both callers, with the
// admin-only rows behind showExtendedDetails — so each variant keeps the
// exact surface it had before the extraction.

const baseCertificate = {
  id: 'cert-1',
  status: 'valid',
  documentTitle: 'Contract for Signing',
  created_at: '2026-01-01T00:00:00Z',
  hash: 'abc123',
};

const enhancedCertificate = {
  ...baseCertificate,
  type: 'enhanced' as const,
  verificationLevel: 'advanced' as const,
  blockchain_timestamp: '2026-01-02T00:00:00Z',
};

function makeController(
  certificate: CertificateModalController['selectedCertificate']
): CertificateModalController {
  return {
    certificateModalOpen: true,
    setCertificateModalOpen: vi.fn(),
    selectedCertificate: certificate,
    verifying: false,
    handleVerifyCertificate: vi.fn(),
  };
}

describe('CertificateModal (shared)', () => {
  it('renders the core fields both variants always showed', () => {
    render(<CertificateModal controller={makeController(baseCertificate)} description="View it" />);

    expect(screen.getByText('cert-1')).toBeInTheDocument();
    expect(screen.getByText('Contract for Signing')).toBeInTheDocument();
    expect(screen.getByText('abc123')).toBeInTheDocument();
    expect(screen.getByText('Certificate ID')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Generated At')).toBeInTheDocument();
    expect(screen.getByText('Verification Hash')).toBeInTheDocument();
  });

  it('hides the admin-only rows by default (dashboard surface unchanged)', () => {
    render(<CertificateModal controller={makeController(enhancedCertificate)} description="d" />);

    expect(screen.queryByText('Certificate Type')).not.toBeInTheDocument();
    expect(screen.queryByText('Verification Level')).not.toBeInTheDocument();
    expect(screen.queryByText('Blockchain Timestamp')).not.toBeInTheDocument();
    expect(screen.queryByText('Enhanced Security Certificate')).not.toBeInTheDocument();
    // the dashboard hero never varied by type
    expect(screen.queryByText('Enhanced Security Features')).not.toBeInTheDocument();
  });

  it('shows type and verification level when extended details are enabled', () => {
    render(
      <CertificateModal
        controller={makeController(baseCertificate)}
        description="d"
        showExtendedDetails
      />
    );

    expect(screen.getByText('Certificate Type')).toBeInTheDocument();
    expect(screen.getByText('Verification Level')).toBeInTheDocument();
    // both badges fall back to "Standard" for a plain certificate
    expect(screen.getAllByText('Standard').length).toBeGreaterThanOrEqual(1);
  });

  it('renders the enhanced banner and sections only for enhanced certificates with the flag', () => {
    const { unmount } = render(
      <CertificateModal
        controller={makeController(enhancedCertificate)}
        description="d"
        showExtendedDetails
      />
    );

    expect(screen.getByText('Enhanced Security Certificate')).toBeInTheDocument();
    expect(screen.getByText('Blockchain Timestamp')).toBeInTheDocument();
    expect(screen.getByText('Enhanced Security Features')).toBeInTheDocument();
    expect(screen.getByText('Chain of Custody')).toBeInTheDocument();

    unmount();
    render(
      <CertificateModal
        controller={makeController(baseCertificate)}
        description="d"
        showExtendedDetails
      />
    );
    expect(screen.queryByText('Blockchain Timestamp')).not.toBeInTheDocument();
    expect(screen.queryByText('Enhanced Security Features')).not.toBeInTheDocument();
  });

  it('wires verify and close to the controller', () => {
    const controller = makeController(baseCertificate);
    render(<CertificateModal controller={controller} description="d" />);

    fireEvent.click(screen.getByText('Verify Certificate'));
    expect(controller.handleVerifyCertificate).toHaveBeenCalledTimes(1);

    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    const footerClose = closeButtons[closeButtons.length - 1]; // after the dialog X
    expect(footerClose).toBeDefined();
    fireEvent.click(footerClose!);
    expect(controller.setCertificateModalOpen).toHaveBeenCalledWith(false);
  });

  it('shows the verifying state on the verify button', () => {
    const controller = { ...makeController(baseCertificate), verifying: true };
    render(<CertificateModal controller={controller} description="d" />);

    expect(screen.getByText('Verifying...')).toBeInTheDocument();
    expect(screen.getByText('Verifying...').closest('button')).toBeDisabled();
  });

  it('renders nothing inside the dialog without a certificate', () => {
    render(<CertificateModal controller={makeController(null)} description="d" />);
    expect(screen.queryByText('Certificate ID')).not.toBeInTheDocument();
  });
});
