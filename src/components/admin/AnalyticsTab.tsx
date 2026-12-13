import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TabsContent } from '@/components/ui/tabs';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import type { AdminDashboardController } from '@/hooks/useAdminData';

interface AnalyticsTabProps {
  controller: AdminDashboardController;
}

export const AnalyticsTab = ({ controller }: AnalyticsTabProps) => {
  const { data } = controller;

  return (
    <TabsContent value="analytics" className="space-y-4">
            <Card className="bg-gradient-card shadow-card">
              <CardHeader>
                <CardTitle>Analytics & Reports</CardTitle>
                <CardDescription>
                  System analytics and performance metrics
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {!data.analyticsData ? (
                  <div className="flex items-center justify-center h-64">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <div>
                      <h4 className="font-medium text-foreground mb-4">User Growth</h4>
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={data.analyticsData.users}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="day" />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="count" stroke="#8884d8" name="New Users" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <h4 className="font-medium text-foreground mb-4">Document Stats</h4>
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={data.analyticsData.documents}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="day" />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="created" stroke="#82ca9d" name="Created" />
                          <Line type="monotone" dataKey="signed" stroke="#ffc658" name="Signed" />
                          <Line type="monotone" dataKey="completed" stroke="#ff8042" name="Completed" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
  );
};
