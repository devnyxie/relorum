// Shared brand row (icon + wordmark) between the consumer sidebar and the
// admin sidebar - both rendered this identically before, including the
// same undersized text-subhead literal (see sidebar.tsx/admin-sidebar.tsx).
export function SidebarBrand({
  label,
  collapseAction,
}: {
  label: string;
  collapseAction?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 px-5 pb-4 pt-5">
      <img src="/icon-light.svg" alt="" className="size-6" />
      <span className="text-base font-medium tracking-tight text-muted-foreground">{label}</span>
      {collapseAction && <span className="ml-auto">{collapseAction}</span>}
    </div>
  );
}
