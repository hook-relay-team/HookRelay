import { FolderPlus, Laptop, LogOut, Moon, Sun } from '@/components/icons';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Kbd,
  useTheme,
  type NavItem,
} from '@/components';
import { useLogout } from '@/features/auth/api';
import { useProjects } from '@/features/projects/api';
import { useUi } from '@/stores/ui';

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  icon?: React.ComponentType<{ className?: string }>;
  keywords?: string[];
  run: () => void;
}

/** Global ⌘K / Ctrl+K. Mounted once inside the app layout. */
export function usePaletteHotkey() {
  const setOpen = useUi((s) => s.setPalette);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useUi.getState().paletteOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);
}

export function CommandPalette({
  projectId,
  nav,
  extra = [],
}: {
  projectId: string;
  nav: NavItem[];
  /** Feature commands such as "Create endpoint". */
  extra?: PaletteCommand[];
}) {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPalette);
  const navigate = useNavigate();
  const { setTheme } = useTheme();
  const { data: projects = [] } = useProjects();
  const logout = useLogout();

  const close = () => setOpen(false);
  const run = (fn: () => void) => () => {
    close();
    fn();
  };

  const commands: PaletteCommand[] = [
    ...nav.map<PaletteCommand>((n) => ({
      id: `nav-${n.to}`,
      group: 'Go to',
      label: n.label,
      icon: n.icon,
      run: () => (n.external ? window.open(n.to, '_blank', 'noopener') : void navigate(n.to)),
    })),
    ...extra,
    ...projects
      .filter((p) => p.id !== projectId)
      .map<PaletteCommand>((p) => ({
        id: `project-${p.id}`,
        group: 'Switch project',
        label: p.name,
        icon: FolderPlus,
        run: () => void navigate(`/p/${p.id}`),
      })),
    {
      id: 'theme-light',
      group: 'Theme',
      label: 'Light theme',
      icon: Sun,
      keywords: ['appearance'],
      run: () => setTheme('light'),
    },
    {
      id: 'theme-dark',
      group: 'Theme',
      label: 'Dark theme',
      icon: Moon,
      keywords: ['appearance'],
      run: () => setTheme('dark'),
    },
    {
      id: 'theme-system',
      group: 'Theme',
      label: 'System theme',
      icon: Laptop,
      keywords: ['appearance'],
      run: () => setTheme('system'),
    },
    {
      id: 'logout',
      group: 'Account',
      label: 'Sign out',
      icon: LogOut,
      run: () => logout.mutate(undefined, { onSettled: () => void navigate('/login') }),
    },
  ];
  const groups = [...new Set(commands.map((c) => c.group))];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showClose={false}
        className="top-[20%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">Search for a page or an action</DialogDescription>
        <Command>
          <CommandInput placeholder="Type a command or search…" />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            {groups.map((g) => (
              <CommandGroup key={g} heading={g}>
                {commands
                  .filter((c) => c.group === g)
                  .map((c) => {
                    const Icon = c.icon;
                    return (
                      <CommandItem
                        key={c.id}
                        value={`${c.group} ${c.label}`}
                        keywords={c.keywords}
                        onSelect={run(c.run)}
                      >
                        {Icon && <Icon aria-hidden />}
                        {c.label}
                      </CommandItem>
                    );
                  })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
        <div className="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> navigate
          </span>
          <span>
            <Kbd>↵</Kbd> select
          </span>
          <span>
            <Kbd>esc</Kbd> close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
