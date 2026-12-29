import type { CSSProperties } from "react";
import type { User } from "../../shared/types";

interface AvatarProps {
  user: Pick<User, "name" | "avatarColor">;
  size?: "xs" | "sm" | "md";
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "?";
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

const SIZES = {
  xs: "size-5 text-xs",
  sm: "size-7 text-xs",
  md: "size-10 text-sm",
};

/** Always shown next to the person's name, so screen readers skip it. */
export function Avatar({ user, size = "sm" }: AvatarProps) {
  return (
    <span
      className={`avatar ${SIZES[size]}`}
      style={{ "--person": user.avatarColor } as CSSProperties}
      aria-hidden="true"
    >
      {size === "xs" ? initials(user.name)[0] : initials(user.name)}
    </span>
  );
}
