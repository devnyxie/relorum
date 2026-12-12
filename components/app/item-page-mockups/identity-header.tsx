"use client";

import { Link2, RefreshCw, RotateCcw, StickyNote, Undo2 } from "lucide-react";
import { TYPE_META } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemIcon } from "../item-icon";
import { type MockApi, isCancelled } from "./mock-item";

// A contact card's top: the item centred, then four equal round actions.
// Cancelled sits beside Log as a peer - recording what you did, not a
// danger - and Delete stays in the toolbar menu.
export function IdentityHeader({ api, onNote }: { api: MockApi; onNote?: () => void }) {
  const { item } = api;
  const cancelled = isCancelled(item);
  const bankFed = item.source.kind === "bank";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col items-center gap-2 text-center">
        <ItemIcon item={item} size="xl" />
        <h1 className="text-title2 font-semibold tracking-tight text-foreground">{item.name}</h1>
        <p className="text-footnote text-muted-foreground">
          {TYPE_META[item.type].label}
          {item.tags.length > 0 && ` · ${item.tags.join(", ")}`}
        </p>
      </header>
      <div className="grid grid-cols-4 gap-2">
        <QuickAction
          icon={<RefreshCw />}
          label={bankFed ? "Auto" : "Log"}
          primary
          disabled={cancelled || bankFed}
          onClick={api.logPayment}
        />
        <QuickAction icon={<Link2 />} label={bankFed ? "Bank" : "Link"} />
        <QuickAction icon={<StickyNote />} label="Note" onClick={onNote} />
        {cancelled ? (
          <QuickAction icon={<RotateCcw />} label="Resume" onClick={api.resume} />
        ) : (
          <QuickAction icon={<Undo2 />} label="Cancelled" onClick={api.cancel} />
        )}
      </div>
    </div>
  );
}

function QuickAction({
  icon,
  label,
  primary,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const filled = primary && !disabled;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex flex-col items-center gap-1.5 rounded-2xl py-3 text-footnote transition-colors disabled:opacity-40 [&_svg]:size-5",
        filled ? "bg-accent text-accent-foreground" : "bg-card text-accent ring-1 ring-foreground/8 hover:bg-muted",
      )}
    >
      {icon}
      <span className={filled ? undefined : "text-foreground"}>{label}</span>
    </button>
  );
}
