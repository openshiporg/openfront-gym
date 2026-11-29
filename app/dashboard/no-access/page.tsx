import { NoAccessPage } from '@/features/dashboard/screens/NoAccessPage';
import { getDashboardUser } from '@/features/platform/lib/current-user';

export default async function Page() {
  const user = await getDashboardUser();
  return <NoAccessPage staff={Boolean(user?.role?.canAccessDashboard)} />;
}
