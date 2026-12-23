import { DashboardLayout } from "@/components/dashboard-layout";
import { loadServerConfig } from "@/lib/server-config";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardLayout serverConfig={await loadServerConfig()}>
      {children}
    </DashboardLayout>
  );
}
