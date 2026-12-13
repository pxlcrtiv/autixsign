import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Filter, CheckCircle, AlertTriangle, Clock, Activity } from 'lucide-react';
import type { AdminDashboardController } from '@/hooks/useAdminData';
import { useToast } from '@/hooks/use-toast';

interface AuditTrailTabProps {
  controller: AdminDashboardController;
}

export const AuditTrailTab = ({ controller }: AuditTrailTabProps) => {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    // Open synchronously (inside the click gesture) — a window.open after
    // a multi-second await is reliably swallowed by popup blockers.
    const win = window.open('', '_blank', 'noopener');
    try {
      const url = await handleGenerateAuditTrail(selectedRequestId);
      if (url && win) {
        win.location.href = url;
      } else if (win) {
        win.close();
      } else if (url) {
        toast({ title: 'Popup blocked', description: 'Allow popups to download the audit trail.' });
      }
    } finally {
      setExporting(false);
    }
  };


// Audit-action → icon (moved out of the data hook: presentation, not data)
function getActionIcon(action: string) {
  switch (action.toLowerCase()) {
    case 'created':
    case 'sent':
    case 'completed':
      return <CheckCircle className="w-4 h-4 text-green-500" />;
    case 'voided':
    case 'failed':
      return <AlertTriangle className="w-4 h-4 text-red-500" />;
    case 'reminded':
    case 'viewed':
      return <Clock className="w-4 h-4 text-amber-500" />;
    default:
      return <Activity className="w-4 h-4 text-blue-500" />;
  }
}
  const {
    logFilter,
    setLogFilter,
    dateRange,
    setDateRange,
    selectedRequestId,
    handleGenerateAuditTrail,
    setSelectedRequestId,
    requestIds,
    searchQuery,
    setSearchQuery,
    fetchAuditLogs,
    resetFilters,
    auditLogs,
    loadingLogs,
    formatDate,
  } = controller;

  return (
    <TabsContent value="audit-trail" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Audit Trail Viewer</CardTitle>
                <CardDescription>
                  System-wide activity log and security monitoring
                </CardDescription>
              </CardHeader>
              <CardContent>
                {/* Filters */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Filter by Action</label>
                    <Select value={logFilter} onValueChange={setLogFilter}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select action type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Actions</SelectItem>
                        <SelectItem value="document">Document Actions</SelectItem>
                        <SelectItem value="signature">Signature Actions</SelectItem>
                        <SelectItem value="system">System Actions</SelectItem>
                        <SelectItem value="user">User Actions</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Date Range</label>
                    <Select value={dateRange} onValueChange={setDateRange}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select date range" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="24h">Last 24 hours</SelectItem>
                        <SelectItem value="7d">Last 7 days</SelectItem>
                        <SelectItem value="30d">Last 30 days</SelectItem>
                        <SelectItem value="90d">Last 90 days</SelectItem>
                        <SelectItem value="all">All time</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Request ID</label>
                    <Select value={selectedRequestId} onValueChange={setSelectedRequestId}>
                      <SelectTrigger>
                        <SelectValue placeholder="All requests" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All requests</SelectItem>
                        {requestIds.map(req => (
                          <SelectItem key={req.id} value={req.id}>
                            {req.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={selectedRequestId === 'all' || exporting}
                      onClick={handleExport}
                    >
                      {exporting ? 'Generating…' : 'Export audit trail PDF'}
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Search</label>
                    <div className="flex">
                      <input
                        type="text"
                        placeholder="Search logs..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="flex-1 border border-border rounded-l-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <Button 
                        variant="default" 
                        className="rounded-l-none"
                        onClick={fetchAuditLogs}
                      >
                        <Search className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
                
                <div className="flex justify-between mb-4">
                  <Button variant="outline" onClick={resetFilters}>
                    <Filter className="w-4 h-4 mr-2" />
                    Reset Filters
                  </Button>
                  <div className="text-sm text-muted-foreground">
                    Showing {auditLogs.length} logs
                  </div>
                </div>
                
                {/* Audit Logs Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Time</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Action</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">User</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Document</th>
                        <th className="text-left py-3 px-4 font-medium text-muted-foreground">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingLogs ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
                            <p className="mt-2 text-sm text-muted-foreground">Loading logs...</p>
                          </td>
                        </tr>
                      ) : auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            No audit logs found
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id} className="border-b border-border hover:bg-background/50">
                            <td className="py-3 px-4 text-sm text-muted-foreground">
                              {formatDate(log.created_at)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center space-x-2">
                                {getActionIcon(log.action)}
                                <span className="text-sm font-medium text-foreground capitalize">
                                  {log.action}
                                </span>
                                {log.action_category && (
                                  <Badge variant="outline" className="text-xs">
                                    {log.action_category}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-sm text-foreground">
                              {log.user_email || 'System'}
                            </td>
                            <td className="py-3 px-4 text-sm text-foreground">
                              {log.request_title || 
                               (log.signature_request_id ? `Request ${log.signature_request_id.substring(0, 8)}` : 'N/A')}
                            </td>
                            <td className="py-3 px-4 text-sm text-muted-foreground max-w-xs truncate">
                              {log.details}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
  );
};
