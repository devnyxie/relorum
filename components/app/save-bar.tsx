"use client";

import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The one place several values are saved together (see lib/save.ts): a
// floating pill that rises while there are unsaved changes, Discord-style.
// Single values autosave instead and never need it.
export function SaveBar({
  dirty,
  saveLabel = "Save",
  saveDisabled,
  onSave,
  onReset,
  className,
}: {
  dirty: boolean;
  saveLabel?: string;
  saveDisabled?: boolean;
  onSave: () => void;
  onReset: () => void;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {dirty && (
        <motion.div
          role="region"
          aria-label="Unsaved changes"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
          className={cn(
            "flex items-center gap-2 rounded-2xl bg-popover py-2 pl-4 pr-2 shadow-(--shadow-elevated) ring-1 ring-foreground/10",
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate text-footnote text-muted-foreground">Unsaved changes</span>
          <Button variant="ghost" size="sm" onClick={onReset}>
            Reset
          </Button>
          <Button size="sm" disabled={saveDisabled} onClick={onSave}>
            {saveLabel}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
