// Shared label-above-input wrapper for the add-item flow (add-item-manual-fields.tsx,
// add-item-series-picker.tsx) - relocated out of add-item-modal.tsx now that
// more than one file needs it. `error`, when set, renders below the input
// (today's form only ever disabled Save silently on an invalid field with no
// explanation - this closes that gap for the cases that actually validate,
// see add-item-manual-fields.tsx's stock-range/price checks).
export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-caption2 font-medium uppercase tracking-wide text-faint">{label}</span>
      {children}
      {error && <span className="text-caption2 text-destructive">{error}</span>}
    </label>
  );
}
