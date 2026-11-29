import { redirect } from "next/navigation";
import { gymGraphql as keystoneClient } from "@/features/platform/lib/gym-graphql";

export type DashboardUser = {
  id: string;
  email: string;
  name: string;
  organization?: { id: string } | null;
  role?: {
    canAccessDashboard?: boolean;
    canManageAllRecords?: boolean;
    canManageSettings?: boolean;
    canManageOnboarding?: boolean;
    canManageCheckIns?: boolean;
    canManageFacilities?: boolean;
    canViewReports?: boolean;
    canManagePeople?: boolean;
    canSeeOtherPeople?: boolean;
    canEditOtherPeople?: boolean;
    canManageRetail?: boolean;
    canManageAppointments?: boolean;
    canManagePrograms?: boolean;
    canManageRoles?: boolean;
    canManageCommunications?: boolean;
    isInstructor?: boolean;
  } | null;
} | null;

export async function getDashboardUser(): Promise<DashboardUser> {
  const query = `
    query DashboardCurrentUser {
      authenticatedItem {
        ... on User {
          id
          email
          name
          organization { id }
          role {
            canAccessDashboard
            canManageAllRecords
            canManageSettings
            canManageOnboarding
            canManageCheckIns
            canManageFacilities
            canViewReports
            canManagePeople
            canSeeOtherPeople
            canEditOtherPeople
            canManageRetail
            canManageAppointments
            canManagePrograms
            canManageRoles
            canManageCommunications
            isInstructor
          }
        }
      }
    }
  `;

  const response = await keystoneClient<{ authenticatedItem: DashboardUser }>(query);
  if (!response.success) return null;
  return response.data?.authenticatedItem ?? null;
}

export async function requireDashboardUser() {
  const user = await getDashboardUser();

  if (!user) {
    redirect("/dashboard/signin");
  }

  if (!user.role?.canAccessDashboard) {
    redirect("/dashboard/no-access");
  }

  return user;
}

type DashboardRole = NonNullable<NonNullable<DashboardUser>["role"]>;

/** A page whose server query refuses a role sends that role to no-access instead of throwing a 500. */
export async function requireDashboardRole(allowed: (role: DashboardRole) => boolean) {
  const user = await requireDashboardUser();
  if (!user.role || !allowed(user.role)) redirect("/dashboard/no-access");
  return user;
}

export async function requireDashboardManager() {
  const user = await requireDashboardUser();

  if (!user.role?.canManageAllRecords) {
    redirect("/dashboard/no-access");
  }

  return user;
}

/** People directory and recovery: scoped people staff, not only global operators. */
export async function requirePeopleManager() {
  const user = await requireDashboardUser();
  const role = user.role;
  if (!role?.canManageAllRecords && !role?.canManagePeople && !role?.canSeeOtherPeople && !role?.canEditOtherPeople) {
    redirect("/dashboard/no-access");
  }
  return user;
}

export async function requireReportsViewer() {
  const user = await requireDashboardUser();

  if (!user.role?.canViewReports && !user.role?.canManageAllRecords) {
    redirect("/dashboard/no-access");
  }

  return user;
}

export async function requireSettingsManager() {
  const user = await requireDashboardUser();

  if (!user.role?.canManageSettings && !user.role?.canManageAllRecords) {
    redirect("/dashboard/no-access");
  }

  return user;
}

/** Raw data tables a staff page is built on, with the capability that page's menu entry needs. */
const STAFF_RECORD_LISTS: Record<string, (role: NonNullable<NonNullable<DashboardUser>["role"]>) => boolean> = {
  "contact-messages": (role) => Boolean(role.canManageCommunications),
};

/**
 * The generic record tables and editors (/dashboard/<list>) are an administrator's tool, the same
 * rule the sidebar uses to list them. Other staff work from the platform pages, so a typed URL
 * sends them to no-access instead of a raw table of every user or a role editor.
 */
export async function requireRecordTableAccess(listPath: string) {
  const user = await requireDashboardUser();
  const role = user.role;
  if (role?.canManageAllRecords || role?.canManageRoles) return user;
  if (role && STAFF_RECORD_LISTS[listPath]?.(role)) return user;
  redirect("/dashboard/no-access");
}
