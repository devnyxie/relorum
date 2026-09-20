import Link from "next/link";
import { cn } from "@/lib/utils";

// One repeated row pattern shared by the consumer sidebar's main nav, its
// Settings footer entry, and the admin sidebar's nav - three real callers,
// previously three near-identical copies of the same `cn(...)` block.
export function SidebarNavLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
        active
          ? "bg-raised text-foreground"
          : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
    </Link>
  );
}
