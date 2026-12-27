// A titled part of a detail sheet: what it is, its value or control, and one
// plain line.
export function SheetSection({
  title,
  trailing,
  about,
  children,
}: {
  title: string;
  trailing?: React.ReactNode;
  about: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <div className="flex min-h-7 items-center justify-between gap-3">
          <h3 className="text-subhead font-semibold text-foreground">{title}</h3>
          {trailing}
        </div>
        <p className="text-footnote leading-relaxed text-muted-foreground">{about}</p>
      </div>
      {children}
    </section>
  );
}

export function SectionValue({ color, children }: { color?: string; children: React.ReactNode }) {
  return (
    <span className="shrink-0 text-subhead font-semibold tabular-nums text-foreground" style={{ color }}>
      {children}
    </span>
  );
}
