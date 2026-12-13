// Access rules for the completed-document endpoint (issue #46 item 4).
//
// The endpoint serves two actions over one resource (the assembled,
// fully-signed PDF stored at signature_requests.completed_document_path):
//   * 'url'     — mint a download URL: the request's sender or an admin;
//   * 'rebuild' — re-run assembly (process-pdf is idempotent): admin only,
//                 because it consumes a service-role function call to do
//                 work the sender cannot trigger themselves.
//
// Pure by design: the function file resolves caller identity and admin
// role with queries, then hands the facts here.
//
// Owner = documents.user_id: the Dashboard only lists a document under its
// owner, so that is the identity the UI's own visibility rule implies.

export interface CompletedDocumentAccessInput {
  /** documents.user_id — the owner whose dashboard lists the document. */
  ownerId: string;
  /** auth.users id of the authenticated caller. */
  callerId: string;
  /** Whether the caller holds the admin role. */
  isAdmin: boolean;
}

export interface CompletedDocumentAccess {
  canView: boolean;
  canRebuild: boolean;
}

export function resolveCompletedDocumentAccess(
  input: CompletedDocumentAccessInput
): CompletedDocumentAccess {
  const { ownerId, callerId, isAdmin } = input;
  const isOwner = callerId !== '' && callerId === ownerId;
  return {
    canView: isAdmin || isOwner,
    canRebuild: isAdmin,
  };
}
