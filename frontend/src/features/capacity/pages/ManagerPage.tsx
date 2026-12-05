import React from "react";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { type AuthenticatedUser } from "../../../shared/types/domain";
import { ManagerDashboard } from "../components/ManagerDashboard";

interface ManagerPageProps {
  currentUser: AuthenticatedUser;
  onOpenAccount: () => void;
  onLogout: () => Promise<void>;
}

export const ManagerPage: React.FC<ManagerPageProps> = ({
  currentUser,
  onOpenAccount,
  onLogout,
}) => {
  return (
    <WorkspaceLayout
      areaBadge="Área Privada do Gestor"
      currentUser={currentUser}
      onOpenAccount={onOpenAccount}
      onLogout={onLogout}
    >
      <ManagerDashboard currentUser={currentUser} />
    </WorkspaceLayout>
  );
};
