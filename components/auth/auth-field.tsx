"use client";

import { useId } from "react";

// A labelled auth input with the one line below it: the error when there
// is one, otherwise the hint. `children` gets the ids to wire up.
export function AuthField({
  label,
  hint,
  error,
  action,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  action?: React.ReactNode;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-footnote font-medium text-foreground/90">
          {label}
        </label>
        {action}
      </div>
      {children({ id, describedBy: note ? noteId : undefined, invalid: !!error })}
      {note && (
        <p id={noteId} role={error ? "alert" : undefined} className={error ? "text-caption text-destructive" : "text-caption text-muted-foreground"}>
          {note}
        </p>
      )}
    </div>
  );
}

export function AuthHeading({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-2">
      <h1 className="text-title1 font-semibold tracking-[-0.025em] text-balance">{title}</h1>
      {description && <p className="text-subhead text-pretty text-muted-foreground">{description}</p>}
    </div>
  );
}

export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-footnote text-destructive">
      {children}
    </p>
  );
}
