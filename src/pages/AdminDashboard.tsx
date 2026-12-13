import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Users, FileText, Activity, DollarSign, PenTool, LogOut } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAdminData } from '@/hooks/useAdminData';
import { UsersTab } from '@/components/admin/UsersTab';
import { DocumentsTab } from '@/components/admin/DocumentsTab';
import { AuditTrailTab } from '@/components/admin/AuditTrailTab';
import { AnalyticsTab } from '@/components/admin/AnalyticsTab';
import { CertificateModal } from '@/components/certificate/CertificateModal';

const AdminDashboard = () => {
  const controller = useAdminData();
  const { data, ui, actions } = controller;

  if (data.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-gradient-card shadow-card border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link to="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
                <PenTool className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold text-foreground">AutoSign Admin</span>
            </Link>
            <nav className="hidden md:flex space-x-6">
              <Link to="/admin" className="text-foreground font-medium">Admin</Link>
              <Link to="/dashboard" className="text-muted-foreground hover:text-foreground transition-smooth">Dashboard</Link>
              <Link to="/billing" className="text-muted-foreground hover:text-foreground transition-smooth">Billing</Link>
            </nav>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm text-muted-foreground">Welcome, {data.user?.email}</span>
            <Button variant="outline" onClick={actions.handleSignOut}>
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        {/* Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{data.stats.totalUsers}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Documents</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{data.stats.totalDocuments}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Active Subscriptions</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{data.stats.activeSubscriptions}</div>
            </CardContent>
          </Card>
          
          <Card className="bg-gradient-card shadow-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Revenue (this month)</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {Object.keys(data.stats.revenueThisMonth).length === 0 ? (
                // schema default currency (payment_transactions.currency
                // DEFAULT 'USD') — populated lines carry their own code
                <div className="text-2xl font-bold text-foreground">USD 0.00</div>
              ) : (
                Object.entries(data.stats.revenueThisMonth).map(([code, amount]) => (
                  <div key={code} className="text-2xl font-bold text-foreground">
                    {code}{' '}
                    {amount.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Tabs for different admin views */}
        <Tabs defaultValue="users" value={ui.activeTab} onValueChange={ui.setActiveTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="audit-trail">Audit Trail</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>
          
          <UsersTab controller={controller} />
          
          <DocumentsTab controller={controller} />
          
          <AnalyticsTab controller={controller} />
          
          <AuditTrailTab controller={controller} />
        </Tabs>

        <Dialog open={ui.isSubChangeDialogOpen} onOpenChange={ui.setIsSubChangeDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Subscription Change</DialogTitle>
              <DialogDescription>
                Are you sure you want to change the subscription for <strong>{ui.selectedUser?.email}</strong> to <strong>{ui.newSubStatus}</strong>?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => ui.setIsSubChangeDialogOpen(false)}>Cancel</Button>
              <Button onClick={actions.handleSubscriptionChange}>Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Role Change Confirmation Modal */}
        <Dialog open={ui.isRoleChangeDialogOpen} onOpenChange={ui.setIsRoleChangeDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Role Change</DialogTitle>
              <DialogDescription>
                Are you sure you want to change the role for <strong>{ui.selectedUser?.email}</strong> to <strong>{ui.newRole}</strong>?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => ui.setIsRoleChangeDialogOpen(false)}>Cancel</Button>
              <Button onClick={actions.handleRoleChange}>Confirm</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Certificate Modal */}
        <CertificateModal
        controller={controller.certificate}
        description="View detailed information about the document certificate"
        showExtendedDetails
      />
      </div>
    </div>
  );
};

export default AdminDashboard;
