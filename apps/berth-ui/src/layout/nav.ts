import {
  LayoutDashboard,
  Server,
  Boxes,
  Rocket,
  Globe,
  LayoutTemplate,
  Users,
  Settings,
  Building2,
  Palette,
  UserRound,
  ShieldCheck,
  KeyRound,
  Plug,
  Network,
  Gauge,
  Bell,
  DatabaseBackup,
  ScrollText,
  Siren,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  children?: SettingsSection[];
}

export interface SettingsSection {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Only owners and admins see it. */
  managersOnly?: boolean;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'general', label: 'General', description: 'Your organization, its environments and the running version.', icon: Building2 },
  { id: 'branding', label: 'Branding', description: 'Make the panel carry your own name and images.', icon: Palette, managersOnly: true },
  { id: 'account', label: 'Account', description: 'Your profile and how the panel looks to you.', icon: UserRound },
  { id: 'security', label: 'Sign-in & security', description: 'Two-factor, active sessions and single sign-on.', icon: ShieldCheck },
  { id: 'developer', label: 'API & apps', description: 'Tokens, connected apps and MCP access.', icon: KeyRound },
  { id: 'integrations', label: 'Integrations', description: 'Where your code and images come from.', icon: Plug },
  { id: 'networking', label: 'Networking', description: 'The panel domain and public status pages.', icon: Network },
  { id: 'resources', label: 'Resources', description: 'Memory scaling, alerts and the AI advisor.', icon: Gauge },
  { id: 'notifications', label: 'Notifications', description: 'Where Berth tells you about deploys and alerts.', icon: Bell },
  { id: 'backups', label: 'Backups', description: 'Where database backups are stored.', icon: DatabaseBackup },
  { id: 'audit', label: 'Audit log', description: 'Who changed what, and when.', icon: ScrollText },
];

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { label: 'Overview', to: '/', icon: LayoutDashboard, end: true },
      { label: 'Services', to: '/services', icon: Boxes },
      { label: 'Servers', to: '/servers', icon: Server },
      { label: 'Proxy Hosts', to: '/proxy-hosts', icon: Globe },
      { label: 'Deployments', to: '/deployments', icon: Rocket },
      { label: 'Incidents', to: '/incidents', icon: Siren },
    ],
  },
  {
    title: 'Catalog',
    items: [
      { label: 'Templates', to: '/templates', icon: LayoutTemplate },
    ],
  },
  {
    title: 'Organization',
    items: [
      { label: 'Team', to: '/team', icon: Users },
      { label: 'Settings', to: '/settings', icon: Settings, children: SETTINGS_SECTIONS },
    ],
  },
];
