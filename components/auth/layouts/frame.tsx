import Link from "next/link";
import { cn } from "@/lib/utils";

// Pieces the auth layout is built from.

export function BrandMark({ className }: { className?: string }) {
  return (
    <Link
      href="/marketing"
      className={cn("flex w-fit items-center gap-2 rounded-md text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
    >
      <img src="/icon-light.svg" alt="" className="size-6" />
      <span className="text-subhead font-semibold tracking-tight">Relorum</span>
    </Link>
  );
}

export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={cn("flex items-center gap-5 text-caption text-muted-foreground", className)}>
      <Link href="/legal/terms" className="transition-colors hover:text-foreground">
        Terms
      </Link>
      <Link href="/legal/privacy" className="transition-colors hover:text-foreground">
        Privacy
      </Link>
      <a href="mailto:hello@relorum.com" className="transition-colors hover:text-foreground">
        hello@relorum.com
      </a>
    </nav>
  );
}

// The form half of a split layout: brand on top, form centered, legal below.
export function FormColumn({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-1 flex-col px-6 pt-8 pb-6 sm:px-10 lg:min-h-dvh lg:px-16", className)}>
      <BrandMark />
      <div className="flex flex-1 items-center py-12">
        <div className="mx-auto w-full max-w-[380px] lg:mx-0 xl:ml-[8%]">{children}</div>
      </div>
      <LegalLinks />
    </div>
  );
}

// The visual half: a framed window held still while the form scrolls.
export function VisualWindow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="hidden p-3 lg:sticky lg:top-0 lg:block lg:h-dvh">
      <div className={cn("relative h-full overflow-hidden rounded-[24px] bg-surface", className)}>{children}</div>
    </div>
  );
}

// Two columns on desktop, visual left and form right; on phones the form,
// under an optional slim band of the visual.
export function SplitLayout({
  visual,
  mobileVisual,
  children,
}: {
  visual: React.ReactNode;
  mobileVisual?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
      {mobileVisual && <div className="relative mx-3 mt-3 h-40 overflow-hidden rounded-[20px] lg:hidden">{mobileVisual}</div>}
      <FormColumn className="lg:order-2">{children}</FormColumn>
      {visual}
    </main>
  );
}
