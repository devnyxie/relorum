import { BatteryFull, Signal, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

export function IPhone({
  wallpaper,
  className,
  children,
}: {
  wallpaper?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative aspect-[9/19.5] rounded-[48px] bg-[#1c1c1e] p-[9px] shadow-2xl shadow-black/60 ring-1 ring-white/15",
        className,
      )}
    >
      <div
        className="relative flex h-full flex-col overflow-hidden rounded-[39px] bg-background"
        style={wallpaper ? { background: wallpaper } : undefined}
      >
        <div className="absolute top-2.5 left-1/2 z-20 h-[22px] w-[76px] -translate-x-1/2 rounded-full bg-black" />
        <div className="relative z-10 flex h-11 shrink-0 items-center justify-between px-6 pt-1 text-[12px] font-semibold text-white">
          <span>9:41</span>
          <span className="flex items-center gap-1">
            <Signal className="size-3" strokeWidth={3} />
            <Wifi className="size-3" strokeWidth={3} />
            <BatteryFull className="size-4" strokeWidth={2} />
          </span>
        </div>
        {children}
        <div className="absolute bottom-2 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-white/70" />
      </div>
    </div>
  );
}

export function MacWindow({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl bg-[#1c1c1e] shadow-2xl shadow-black/60 ring-1 ring-white/12",
        className,
      )}
    >
      <div className="relative flex h-8 items-center gap-2 border-b border-black/40 px-3">
        <span className="size-3 rounded-full bg-[#FF5F57]" />
        <span className="size-3 rounded-full bg-[#FEBC2E]" />
        <span className="size-3 rounded-full bg-[#28C840]" />
        <span className="absolute inset-x-0 text-center text-caption2 font-medium text-muted-foreground">{title}</span>
      </div>
      {children}
    </div>
  );
}
