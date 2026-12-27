import {
  Users,
  BarChart3,
  CreditCard,
  Calendar,
  Dumbbell,
  MapPin,
  UserCheck,
  LayoutDashboard,
  LucideIcon,
  Settings,
  History,
  Sparkles,
  Building2,
  Inbox,
  KeyRound,
  ClipboardList
} from 'lucide-react';
import { canOpenPlatformPage } from '../../dashboard/lib/sidebarAccess';

export interface PlatformNavItem {
  title: string;
  href: string;
  color: string;
  description: string;
  icon: LucideIcon;
  group?: string;
}

export interface PlatformNavGroup {
  id: string;
  title: string;
  icon: LucideIcon;
  items: PlatformNavItem[];
}

export const platformNavItems: PlatformNavItem[] = [
  // Standalone Items
  {
    title: 'Billing',
    href: '/platform/billing',
    color: 'emerald',
    description: 'Work recovery queues, provider-backed plan changes, payment evidence, and refunds.',
    icon: CreditCard,
    group: 'standalone'
  },
  {
    title: 'Scheduling',
    href: '/platform/scheduling',
    color: 'violet',
    description: 'Operate recurring templates, dated sessions, capacity, and instructor assignments.',
    icon: Calendar,
    group: 'standalone'
  },
  {
    title: 'Check-in',
    href: '/platform/check-in',
    color: 'amber',
    description: 'Validate current membership and record staffed facility entry or exit.',
    icon: UserCheck,
    group: 'standalone'
  },
  {
    title: 'Store Settings',
    href: '/platform/store-settings',
    color: 'slate',
    description: 'Maintain public identity, locale, timezone, facility copy, and opening hours.',
    icon: Settings,
    group: 'standalone'
  },
  {
    title: 'Reports',
    href: '/platform/reports',
    color: 'rose',
    description: 'Review bounded operational revenue, attendance, utilization, and membership health.',
    icon: BarChart3,
    group: 'standalone'
  },
  {
    title: 'Locations',
    href: '/platform/locations',
    color: 'cyan',
    description: 'Maintain facility identity, contact details, and active operating state.',
    icon: MapPin,
    group: 'standalone'
  },

  // Gym Management
  {
    title: 'Members',
    href: '/platform/members',
    color: 'blue',
    description: 'Search profiles, inspect activity, and manage account status.',
    icon: Users,
    group: 'management'
  },
  {
    title: 'Membership Plans',
    href: '/platform/membership-plans',
    color: 'emerald',
    description: 'Configure paid plans, enforced class credits, freezes, access hours and provider prices.',
    icon: CreditCard,
    group: 'management'
  },
  {
    title: 'Instructors',
    href: '/platform/instructors',
    color: 'violet',
    description: 'Maintain coach profiles, specialties, qualifications, and active status.',
    icon: Dumbbell,
    group: 'management'
  },
  {
    title: 'Class Catalog',
    href: '/platform/class-catalog',
    color: 'amber',
    description: 'Define reusable class formats, difficulty, duration, and equipment context.',
    icon: Calendar,
    group: 'management'
  },
  {
    title: 'Rosters',
    href: '/platform/rosters',
    color: 'orange',
    description: 'Triage session capacity, promote waitlists, and record attendance outcomes.',
    icon: Users,
    group: 'management'
  },
  { title: 'Operations follow-up', href: '/platform/operations', color: 'amber', description: 'Resolve notices, waiver verification, safety closures, privacy and financial exceptions.', icon: ClipboardList, group: 'standalone' },
  { title: 'Messages', href: '/contact-messages', color: 'blue', description: 'Read storefront contact messages and track each reply.', icon: Inbox, group: 'standalone' },
  { title: 'Your account', href: '/platform/account', color: 'slate', description: 'Change your own sign-in email and password.', icon: KeyRound, group: 'standalone' },
  { title: 'Retail', href: '/platform/retail', color: 'emerald', description: 'Record settled sales, stock movements, returns and cash close variances.', icon: CreditCard, group: 'management' },
  { title: 'Contact imports', href: '/platform/imports', color: 'cyan', description: 'Preview contact imports and resolve identity conflicts without changing financial history.', icon: Users, group: 'management' },
  { title: 'Training', href: '/platform/training', color: 'violet', description: 'Reserve personal training, operate prepaid service credits and review coaching assignments.', icon: Dumbbell, group: 'management' },
];

export const platformStandaloneItems = platformNavItems.filter(item => item.group === 'standalone')

export const platformNavGroups: PlatformNavGroup[] = [
  {
    id: 'management',
    title: 'Management',
    icon: Users,
    items: platformNavItems.filter(item => item.group === 'management')
  }
];

/**
 * The shared Sidebar calls this without a user, as in E-commerce: every platform page is listed
 * and each page enforces its own permissions server-side. A caller with a user gets role filtering.
 */
export function getPlatformNavItemsWithBasePath(basePath: string, user?: any) {
  if (!user) return platformNavItems.map(item => ({ ...item, href: `${basePath}${item.href}` }));
  const role = user.role ?? {};

  return platformNavItems
    .filter(item => {
      // These two pages' guards differ from the sidebar's rule: imports has no full-access exception, and Messages is a record list.
      if (item.title === 'Contact imports') return Boolean(role.canManagePeople);
      if (item.title === 'Messages') return Boolean(role.canManageAllRecords || role.canManageCommunications);
      // Every other page follows the sidebar's own rule, so Home never hides a page the role can already open.
      return canOpenPlatformPage(item.href.split('/').pop() ?? '', role);
    })
    .map(item => ({
      ...item,
      href: `${basePath}${item.href}`,
    }));
}

export function getIconForNavItem(title: string): LucideIcon {
  if (title === 'Onboarding') return Sparkles;
  const item = platformNavItems.find(navItem => navItem.title === title);
  return item?.icon || LayoutDashboard;
}
