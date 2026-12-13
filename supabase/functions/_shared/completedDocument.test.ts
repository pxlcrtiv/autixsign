import { describe, it, expect } from 'vitest';
import { resolveCompletedDocumentAccess } from './completedDocument';

// Issue #46 item 4: the completed-document endpoint serves two actions —
// minting a download URL (sender or admin) and triggering a rebuild
// (admin only). The rules are pure; the function file does the queries.

describe('resolveCompletedDocumentAccess', () => {
  const owner = { ownerId: 'u-sender', callerId: 'u-sender', isAdmin: false };

  it('lets the document owner view but not rebuild', () => {
    expect(resolveCompletedDocumentAccess(owner)).toEqual({
      canView: true,
      canRebuild: false,
    });
  });

  it('lets an admin view AND rebuild', () => {
    expect(
      resolveCompletedDocumentAccess({
        ownerId: 'u-sender',
        callerId: 'u-admin',
        isAdmin: true,
      })
    ).toEqual({ canView: true, canRebuild: true });
  });

  it('denies a stranger both actions', () => {
    expect(
      resolveCompletedDocumentAccess({
        ownerId: 'u-sender',
        callerId: 'u-stranger',
        isAdmin: false,
      })
    ).toEqual({ canView: false, canRebuild: false });
  });

  it('gives an admin who is also the sender both actions', () => {
    expect(
      resolveCompletedDocumentAccess({
        ownerId: 'u-sender',
        callerId: 'u-sender',
        isAdmin: true,
      })
    ).toEqual({ canView: true, canRebuild: true });
  });

  it('denies everything for a missing caller id', () => {
    expect(
      resolveCompletedDocumentAccess({
        ownerId: 'u-sender',
        callerId: '',
        isAdmin: false,
      })
    ).toEqual({ canView: false, canRebuild: false });
  });
});
