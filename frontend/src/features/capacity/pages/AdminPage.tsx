import React from "react";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { type AuthenticatedUser } from "../../../shared/types/domain";
import { AdminDashboard } from "../components/AdminDashboard";

interface AdminPageProps {
  currentUser: AuthenticatedUser;
  onOpenAccount: () => void;
  onLogout: () => Promise<void>;
  onPublicCatalogChanged?: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  currentUser,
  onOpenAccount,
  onLogout,
  onPublicCatalogChanged,
}) => {
  return (
    <WorkspaceLayout
      areaBadge="Painel Administrativo"
      currentUser={currentUser}
      onOpenAccount={onOpenAccount}
      onLogout={onLogout}
    >
      <AdminDashboard
        currentUser={currentUser}
        onPublicCatalogChanged={onPublicCatalogChanged}
      />
    </WorkspaceLayout>
  );
};
