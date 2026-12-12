"use client";

import { useId } from "react";
import { Plus } from "lucide-react";
import { TYPE_META } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { ItemIcon } from "../item-icon";
import { IdentityHeader } from "./identity-header";
import { ItemMetrics, OptionTiles, PaymentsCard } from "./metric-cards";
import { type MockApi, isCancelled } from "./mock-item";

// The liked parts together, laid out separately per form factor rather
// than one layout stretched: the phone gets the centred identity with four
// round actions; the desktop a compact header with one real button, and
// settings in a side rail where Cancel lives with the subscription status.
export function ConceptSummary({ api }: { api: MockApi }) {
  return (
    <>
      <div className="@3xl:hidden">
        <PhoneSummary api={api} />
      </div>
      <div className="hidden @3xl:block">
        <DesktopSummary api={api} />
      </div>
    </>
  );
}

function PhoneSummary({ api }: { api: MockApi }) {
  const notesId = useId();
  const focusNotes = () => {
    const el = document.getElementById(notesId);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  };

  return (
    <div className="flex flex-col gap-6 px-4 py-6">
      <IdentityHeader api={api} onNote={focusNotes} />
      <div className="flex flex-col gap-3">
        <ItemMetrics api={api} />
        <PaymentsCard api={api} />
        <OptionTiles api={api} withStatus={false} notesId={notesId} />
      </div>
    </div>
  );
}

function DesktopSummary({ api }: { api: MockApi }) {
  const { item } = api;
  const canLog = !isCancelled(item) && item.source.kind === "manual";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-8 py-10">
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          <ItemIcon item={item} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-title2 font-semibold tracking-tight text-foreground">{item.name}</h1>
            <p className="text-footnote text-muted-foreground">
              {TYPE_META[item.type].label}
              {item.tags.length > 0 && ` · ${item.tags.join(", ")}`}
            </p>
          </div>
        </div>
        {canLog && (
          <Button size="lg" onClick={api.logPayment}>
            <Plus />
            Log renewal
          </Button>
        )}
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)_17rem] items-start gap-6">
        <div className="flex min-w-0 flex-col gap-3">
          <ItemMetrics api={api} />
          <PaymentsCard api={api} />
        </div>
        <aside className="sticky top-6">
          <OptionTiles api={api} stacked />
        </aside>
      </div>
    </div>
  );
}
