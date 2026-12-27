"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { apiUrl } from "@/lib/api-config";
import { cn } from "@/lib/utils";

export type AvatarPerson = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  avatar_updated_at: string | null;
};

// The upload time is in the URL, so a new picture is a new address and the
// old one can stay cached for good.
export function avatarSrc(person: AvatarPerson): string | undefined {
  if (!person.avatar_updated_at) return undefined;
  return apiUrl(`/users/${person.id}/avatar?v=${Date.parse(person.avatar_updated_at)}`);
}

export function personName({ first_name, last_name, email }: Pick<AvatarPerson, "first_name" | "last_name" | "email">): string {
  return `${first_name} ${last_name}`.trim() || email;
}

function initials({ first_name, last_name, email }: AvatarPerson): string {
  const letters = `${first_name.trim().charAt(0)}${last_name.trim().charAt(0)}`;
  return (letters || email.charAt(0)).toUpperCase();
}

// Their picture, or their initials without one (or while it loads).
export function PersonAvatar({
  person,
  size,
  className,
}: {
  person: AvatarPerson;
  size?: "sm" | "default" | "lg";
  className?: string;
}) {
  const src = avatarSrc(person);
  return (
    <Avatar size={size} className={className}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback className={cn("font-medium", size === "lg" ? "text-callout" : "text-caption")}>
        {initials(person)}
      </AvatarFallback>
    </Avatar>
  );
}
