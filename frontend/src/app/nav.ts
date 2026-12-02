import {
  BookOpen,
  Code2,
  House,
  Inbox,
  KeyRound,
  LayoutDashboard,
  ListTree,
  Send,
  Settings,
  UserRound,
  Webhook,
} from '@/components/icons';
import type { NavItem } from '@/components';
import { API_URL } from '@/lib/api';
import type { PaletteCommand } from './CommandPalette';

/** The single source for sidebar links and command-palette navigation. */
export function navItems(projectId: string): NavItem[] {
  const base = `/p/${projectId}`;
  return [
    { to: base, label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: `${base}/endpoints`, label: 'Endpoints', icon: Webhook },
    { to: `${base}/event-types`, label: 'Event types', icon: ListTree },
    { to: `${base}/events`, label: 'Events', icon: Inbox },
    { to: `${base}/deliveries`, label: 'Deliveries', icon: Send },
    { to: `${base}/api-keys`, label: 'API keys', icon: KeyRound },
    { to: `${base}/settings`, label: 'Settings', icon: Settings },
    { to: '/docs', label: 'Documentation', icon: BookOpen, external: true },
    { to: `${API_URL}/api/docs`, label: 'API reference', icon: Code2, external: true },
  ];
}

/** "Create…" actions for the ⌘K palette. The list pages open their form when given ?new=1. */
export function createCommands(projectId: string, go: (to: string) => void): PaletteCommand[] {
  const base = `/p/${projectId}`;
  return [
    {
      id: 'new-endpoint',
      group: 'Create',
      label: 'Create endpoint',
      icon: Webhook,
      keywords: ['add', 'new', 'webhook url'],
      run: () => go(`${base}/endpoints?new=1`),
    },
    {
      id: 'new-api-key',
      group: 'Create',
      label: 'Create API key',
      icon: KeyRound,
      keywords: ['add', 'new', 'token'],
      run: () => go(`${base}/api-keys?new=1`),
    },
    {
      id: 'new-event-type',
      group: 'Create',
      label: 'Create event type',
      icon: ListTree,
      keywords: ['add', 'new', 'catalog'],
      run: () => go(`${base}/event-types?new=1`),
    },
    {
      id: 'home',
      group: 'Go to',
      label: 'Home page',
      icon: House,
      keywords: ['landing', 'website'],
      run: () => go('/'),
    },
    {
      id: 'account',
      group: 'Account',
      label: 'Account settings',
      icon: UserRound,
      keywords: ['profile', 'password'],
      run: () => go(`${base}/account`),
    },
  ];
}
