import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PenTool, LogOut, CheckCircle, Clock, FileSignature, Bell, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import Dock, { getDockItemIcon } from '../components/Dock';
import { documentLimitFor } from "@/lib/planLimits";
import { useDashboardData, type DashboardTab } from '@/hooks/useDashboardData';
import DocumentsTab from '@/components/dashboard/DocumentsTab';
import RequestsTab from '@/components/dashboard/RequestsTab';
import ActivityTab from '@/components/dashboard/ActivityTab';
import SettingsTab from '@/components/dashboard/SettingsTab';

const Dashboard = () => {
  const controller = useDashboardData();
  const {
    user,
    profile,
    documents,
    signatureRequests,
    loading,
    activeTab,
    setActiveTab,
    handleSignOut,
    getSubscriptionProgress,
  } = controller;

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-gradient-card shadow-card border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link to="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
                <PenTool className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold text-foreground">AutoSign</span>
            </Link>
            <nav className="hidden md:flex space-x-6">
              <Link to="/dashboard" className="text-foreground font-medium">Dashboard</Link>
              <Link to="/upload" className="text-muted-foreground hover:text-foreground transition-smooth">Upload</Link>
              <Link to="/billing" className="text-muted-foreground hover:text-foreground transition-smooth">Billing</Link>
            </nav>
          </div>
          <div className="flex items-center space-x-4">
            <Button variant="outline" onClick={handleSignOut}>
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">
            Welcome back, {profile?.full_name || user?.email?.split('@')[0] || 'User'}!
          </h1>
          <p className="text-muted-foreground">
            Manage your documents and signatures from your personal dashboard.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Documents</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{documents.length}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Completed</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {documents.filter(d => d.status === 'completed').length}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {documents.filter(d => d.status === 'sent' || d.status === 'draft').length}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Signature Requests</CardTitle>
              <FileSignature className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {signatureRequests.length}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending Signatures</CardTitle>
              <Bell className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">
                {signatureRequests.reduce((count, request) => {
                  return count + (request.recipients || []).filter(r => r.status !== 'signed').length;
                }, 0)}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="bg-gradient-card shadow-card mb-8">
          <CardHeader>
            <CardTitle>Subscription Status</CardTitle>
            <CardDescription>
              Track your document usage and subscription details
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-foreground">Document Usage</span>
                  <span className="text-sm text-muted-foreground">
                    {documents.length} / {getSubscriptionProgress() === 0 ? 0 :
                      documentLimitFor(profile?.subscription_status)
                    }
                  </span>
                </div>
                <Progress value={getSubscriptionProgress()} className="h-2" />
              </div>
              {!profile?.subscription_status || profile.subscription_status === 'free' && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                  <p className="text-sm text-yellow-800">
                    You're on the {profile?.subscription_status || 'free'} plan with limited documents.
                    <Link to="/billing" className="text-primary hover:underline ml-1">
                      Upgrade for unlimited access
                    </Link>
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="relative">
          <Dock 
            items={[
              { id: 'documents', label: 'My Documents', icon: getDockItemIcon('documents') },
              { id: 'requests', label: 'Signature Requests', icon: getDockItemIcon('requests') },
              { id: 'activity', label: 'Recent Activity', icon: getDockItemIcon('activity') },
              { id: 'settings', label: 'Settings', icon: getDockItemIcon('settings') },
            ].map(item => ({
              ...item,
              active: activeTab === item.id
            }))}
            onItemClick={(itemId) => setActiveTab(itemId as DashboardTab)} 
          />

          <div className="mt-6">
            {/* Documents Tab */}
            {activeTab === 'documents' && (
              <DocumentsTab controller={controller} />
            )}

            {/* Requests Tab */}
            {activeTab === 'requests' && (
              <RequestsTab controller={controller} />
            )}

            {/* Activity Tab */}
            {activeTab === 'activity' && (
              <ActivityTab controller={controller} />
            )}

            {/* Settings Tab */}
            {activeTab === 'settings' && (
              <SettingsTab controller={controller} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
