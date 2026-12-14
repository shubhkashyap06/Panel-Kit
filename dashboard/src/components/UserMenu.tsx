import { LogOut, Monitor } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useTheme, type ThemePref } from '@/lib/theme';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from './ui/menu';

export function UserMenu() {
  const { user, signOut } = useAuth();
  const { pref, set } = useTheme();
  const email = user?.email ?? '';
  const initials = email.slice(0, 2).toUpperCase();

  return (
    <Menu>
      <MenuTrigger className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-ink/[0.05] data-[state=open]:bg-ink/[0.06]">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-2xs font-semibold text-bg">{initials}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-ink-2">{email}</span>
      </MenuTrigger>
      <MenuContent align="start" className="w-[228px]">
        <MenuLabel><span className="flex items-center gap-1.5"><Monitor className="size-3" /> Appearance</span></MenuLabel>
        <MenuRadioGroup value={pref} onValueChange={(v) => set(v as ThemePref)}>
          <MenuRadioItem value="system">Match system</MenuRadioItem>
          <MenuRadioItem value="light">Light</MenuRadioItem>
          <MenuRadioItem value="dark">Dark</MenuRadioItem>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem icon={<LogOut />} onSelect={() => void signOut()}>Sign out</MenuItem>
      </MenuContent>
    </Menu>
  );
}
