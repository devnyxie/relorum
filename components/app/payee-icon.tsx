import { resolveBrandIcon } from "@/lib/icon-map";
import { cn } from "@/lib/utils";

const SIZES = {
  md: { tile: "size-9 rounded-lg text-subhead", logo: "size-5" },
  lg: { tile: "size-12 rounded-xl text-title3", logo: "size-7" },
} as const;

// Who money went to: its logo when it's a known brand, else its initial.
// Never a guessed category icon - a payee's name says too little for one.
export function PayeeIcon({ name, size = "md", className }: { name: string; size?: keyof typeof SIZES; className?: string }) {
  const dims = SIZES[size];
  const brand = resolveBrandIcon(name);
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center bg-foreground/[0.06] font-medium text-muted-foreground ring-1 ring-foreground/5 ring-inset",
        dims.tile,
        className,
      )}
    >
      {brand?.kind === "brand-svg" ? <img src={brand.src} alt="" className={cn("object-contain", dims.logo)} /> : initial}
    </span>
  );
}
