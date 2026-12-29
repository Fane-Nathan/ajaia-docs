import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import type { User } from "../../shared/types";
import { firstName } from "../lib/format";
import { Avatar } from "./Avatar";

interface AccountMenuProps {
  user: User;
  users: User[];
  onSwitch: (email: string) => void;
  onSignOut: () => void;
}

export function AccountMenu({ user, users, onSwitch, onSignOut }: AccountMenuProps) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className="button button-plain gap-1.5 pr-2 pl-1.5"
        aria-label={`Signed in as ${user.name}. Switch account`}
      >
        <Avatar user={user} />
        <span className="hidden sm:inline">{firstName(user.name)}</span>
        <ChevronDown className="size-4 text-ink-soft" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="menu w-76" align="end" sideOffset={6}>
          <Menu.Label className="px-3 pt-1.5 pb-2 text-ink-soft">Switch account to see what others see</Menu.Label>
          <Menu.RadioGroup className="max-h-80 overflow-y-auto" value={user.email} onValueChange={onSwitch}>
            {users.map((person) => (
              <Menu.RadioItem key={person.id} value={person.email} className="menu-item">
                <Avatar user={person} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{person.name}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-soft">{person.email}</span>
                </span>
                <Menu.ItemIndicator>
                  <Check className="size-4" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          <Menu.Separator className="mx-3 my-1.5 h-px bg-line" />
          <Menu.Item className="menu-item" onSelect={onSignOut}>
            Sign out or add an account
          </Menu.Item>
          <p className="px-3 pt-1 pb-2 text-[0.8125rem] text-ink-soft">
            To use two accounts side by side, open the second one in a private window.
          </p>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
