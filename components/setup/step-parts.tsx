import { cn } from "@/lib/utils";

export function StepHeader({ title, description }: { title: string; description: React.ReactNode }) {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-title1 font-semibold leading-tight tracking-tight text-foreground">{title}</h1>
      <p className="max-w-prose text-body leading-relaxed text-muted-foreground">{description}</p>
    </header>
  );
}

// The app's card surface, padded for a step's content.
export function StepCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10", className)}>
      {children}
    </div>
  );
}

// A quiet line under a step's content: what happens next, or where to find
// this later.
export function StepNote({ children }: { children: React.ReactNode }) {
  return <p className="px-1 text-caption leading-relaxed text-faint">{children}</p>;
}
