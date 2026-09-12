import { cn } from "@/lib/utils";

// --raised, not --card: several call sites (e.g. settings-app.tsx's bank
// connection card) place this inside a shadcn Card, which is already
// bg-card - a --card-based fill would blend into that background and go
// invisible. --raised is the next step up the app's elevation scale, so it
// reads against both the page background and a Card's background.
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-raised", className)} />;
}
