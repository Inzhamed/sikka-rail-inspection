import { AdminUserManagement } from "@/components/admin-user-management";
import { DashboardLayout } from "@/components/dashboard-layout";

export default function AdminPanelPage() {
  return (
    <DashboardLayout title="Admin panel" description="Manage who can access the system">
      <div className="p-4 md:p-6">
        <AdminUserManagement />
      </div>
    </DashboardLayout>
  );
}
