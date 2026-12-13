import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Settings } from "lucide-react";
import type { DashboardController } from '@/hooks/useDashboardData';
import EditProfileDialog from './EditProfileDialog';

const SettingsTab = ({ controller }: { controller: DashboardController }) => {
  const {
    profile,
    setEditDialogOpen,
  } = controller;

  return (
    <>
      <div className="space-y-4">
                <Card className="bg-gradient-card shadow-card">
                  <CardHeader>
                    <CardTitle>Account Settings</CardTitle>
                    <CardDescription>Manage your account preferences and subscription</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm font-medium text-foreground">Full Name</label>
                        <p className="text-sm text-muted-foreground mt-1">
                          {profile?.full_name || 'Not set'}
                        </p>
                      </div>
                      <div>
                        <label className="text-sm font-medium text-foreground">Email</label>
                        <p className="text-sm text-muted-foreground mt-1">{profile?.email}</p>
                      </div>
                      <div>
                        <label className="text-sm font-medium text-foreground">Company</label>
                        <p className="text-sm text-muted-foreground mt-1">
                          {profile?.company || 'Not set'}
                        </p>
                      </div>
                      <div>
                        <label className="text-sm font-medium text-foreground">Subscription</label>
                        <p className="text-sm text-muted-foreground mt-1 capitalize">
                          {profile?.subscription_status || 'free'} Plan
                        </p>
                      </div>
                    </div>
                    <div className="pt-4 border-t border-border">
                      <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
                        <Settings className="w-4 h-4 mr-2" />
                        Edit Profile
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>

      <EditProfileDialog controller={controller} />
    </>
  );
};

export default SettingsTab;
