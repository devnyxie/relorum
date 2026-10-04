import { Field as FieldRoot, FieldError, FieldLabel } from "@/components/ui/field";

const labelClass = "text-caption2 font-medium uppercase tracking-wide text-faint";

// Label-above-control wrapper for the add-item flow and the small modals.
// Pass `htmlFor` (the control's id) for a proper label/control association;
// without it the control is wrapped in the label instead, which breaks as
// soon as the control is not the first focusable thing inside (a button
// next to the input, say). `error` renders under the control and marks the
// field invalid for assistive tech.
export function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <FieldRoot data-invalid={error ? true : undefined}>
      {htmlFor ? (
        <>
          <FieldLabel htmlFor={htmlFor} className={labelClass}>
            {label}
          </FieldLabel>
          {children}
        </>
      ) : (
        <label className="flex flex-col gap-2">
          <span className={labelClass}>{label}</span>
          {children}
        </label>
      )}
      {error && <FieldError className="text-caption2">{error}</FieldError>}
    </FieldRoot>
  );
}
