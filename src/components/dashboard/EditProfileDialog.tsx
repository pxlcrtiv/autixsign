import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DashboardController } from '@/hooks/useDashboardData';

const EditProfileDialog = ({ controller }: { controller: DashboardController }) => {
  const { ui, actions } = controller;

  return (
    <Dialog open={ui.editDialogOpen} onOpenChange={ui.setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Profile</DialogTitle>
            <DialogDescription>
              Update your profile information
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="full_name">Full Name</Label>
              <Input
                id="full_name"
                value={ui.editForm.full_name}
                onChange={(e) => ui.setEditForm({ ...ui.editForm, full_name: e.target.value })}
                placeholder="Enter your full name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company">Company</Label>
              <Input
                id="company"
                value={ui.editForm.company}
                onChange={(e) => ui.setEditForm({ ...ui.editForm, company: e.target.value })}
                placeholder="Enter your company name"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => ui.setEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={actions.handleEditProfile}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
  );
};

export default EditProfileDialog;
