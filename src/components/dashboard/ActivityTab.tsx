import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardController } from '@/hooks/useDashboardData';

const ActivityTab = ({ controller }: { controller: DashboardController }) => {
  const { data } = controller;

  return (
    <div className="space-y-4">
                <Card className="bg-gradient-card shadow-card">
                  <CardHeader>
                    <CardTitle>Recent Activity</CardTitle>
                    <CardDescription>Your document and signature history</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {data.documents.map((doc) => (
                        <div key={doc.id} className="flex items-start space-x-4">
                          <div className="w-2 h-2 bg-primary rounded-full mt-2"></div>
                          <div className="flex-1">
                            <p className="text-sm text-foreground">
                              Document "{doc.title}" was {doc.status}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {new Date(doc.updated_at).toLocaleString()}
                            </p>
                          </div>
                        </div>
                      ))}
                      {data.documents.length === 0 && (
                        <p className="text-center text-muted-foreground py-4">
                          No recent activity
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
  );
};

export default ActivityTab;
