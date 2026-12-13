// Status → presentation mapping (ticket #23). Three pages defined a
// function NAMED getStatusColor serving two different domains:
// document status → tailwind background classes, and transaction /
// subscription status → shadcn Badge variants. Honest names, one home.

/** Document status → background utility classes (dashboard badges). */
export function documentStatusColor(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-green-500';
    case 'sent':
      return 'bg-blue-500';
    case 'draft':
      return 'bg-gray-500';
    default:
      return 'bg-gray-500';
  }
}

export type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline';

/** Payment / subscription status → shadcn Badge variant. */
export function statusBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'completed':
    case 'active':
      return 'default';
    case 'pending':
    case 'cancelled':
      return 'secondary';
    case 'failed':
    case 'expired':
      return 'destructive';
    case 'refunded':
    default:
      return 'outline';
  }
}
