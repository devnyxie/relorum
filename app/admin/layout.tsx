"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { AdminSidebar } from "@/components/app/admin-sidebar";

// Separate from app/(app)/layout.tsx on purpose - that shell bundles
// AppStateProvider/the item detail sheet/AddItemModal/CommandPalette, all
// item-tracking concerns irrelevant here. This is a UX-only gate (redirect a
// signed-in non-admin back into the regular app); the real enforcement is
// server-side requireAdmin on every /admin/* API route (see server/admin.go).
function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && (!user || !user.is_admin)) router.replace("/");
  }, [loading, user, router]);

  if (loading || !user?.is_admin) return null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <AdminSidebar />
      {children}
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AdminShell>{children}</AdminShell>
    </AuthProvider>
  );
}
