import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Bell,
  ClipboardCheck,
  Globe,
  LayoutDashboard,
  Users,
  KeyRound,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  CreditCard,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: 'Overview', items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard, end: true }] },
  {
    title: 'Business management',
    items: [
      { label: 'Vendors', to: '/vendors', icon: Store, end: true },
      { label: 'Vendor onboarding', to: '/vendors/onboarding', icon: ClipboardCheck },
      { label: 'Products', to: '/products', icon: Package },
      { label: 'Storefronts', to: '/storefronts', icon: Globe },
      { label: 'Orders', to: '/orders', icon: ShoppingCart },
      { label: 'Plans & subscriptions', to: '/plans', icon: CreditCard },
    ],
  },
  {
    title: 'Monitoring',
    items: [
      { label: 'Activity logs', to: '/activity', icon: Activity },
      { label: 'Notifications', to: '/notifications', icon: Bell },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Admins', to: '/admins', icon: Users },
      { label: 'Roles & permissions', to: '/roles', icon: KeyRound },
      { label: 'Admin management', to: '/admin-management', icon: ShieldCheck },
      { label: 'Settings', to: '/settings', icon: Settings },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

function titleCase(s: string): string {
  const t = s.replace(/-/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Breadcrumb labels for a pathname, e.g. /vendors/new -> ['Vendors', 'Add new']. */
export function crumbsFor(pathname: string): string[] {
  if (pathname === '/') return ['Dashboard'];
  const segments = pathname.split('/').filter(Boolean);
  const top = ALL_ITEMS.find((i) => i.to !== '/' && (pathname === i.to || pathname.startsWith(i.to + '/')));
  const first = top ? top.label : titleCase(segments[0] ?? '');
  const rest = segments.slice(1).map((s) => (s === 'new' ? 'Add new' : titleCase(s)));
  return [first, ...rest];
}
