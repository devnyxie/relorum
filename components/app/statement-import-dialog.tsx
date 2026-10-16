"use client";

import { useId, useState } from "react";
import { FileText, FileUp, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const FORMATS = [
  { label: "CSV", extensions: [".csv"] },
  { label: "OFX", extensions: [".ofx", ".qfx"] },
  { label: "QIF", extensions: [".qif"] },
  { label: "MT940", extensions: [".sta", ".mt940", ".940"] },
  { label: "CAMT.053", extensions: [".xml"] },
];
const EXTENSIONS = FORMATS.flatMap((f) => f.extensions);
const MAX_BYTES = 10 * 1024 * 1024;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function problemWith(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return "That file type isn't a statement we can read. Try a CSV, OFX, QIF, MT940 or CAMT.053 export.";
  }
  if (file.size > MAX_BYTES) return "That file is over 10 MB. Try exporting a shorter date range.";
  return null;
}

// UI only for now: picks and checks a file, but nothing is uploaded yet.
export function StatementImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function choose(next: File | undefined) {
    if (!next) return;
    const issue = problemWith(next);
    setProblem(issue);
    setFile(issue ? null : next);
  }

  function close(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setFile(null);
      setProblem(null);
    }
  }

  function submit() {
    toast.info("Statement import is coming soon", {
      description: "Nothing was uploaded. Connecting your bank is the way to bring transactions in for now.",
    });
    close(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Import a statement</DialogTitle>
          <DialogClose />
        </DialogHeader>
        <DialogBody>
          <p className="text-footnote text-muted-foreground">
            Export your transactions from your bank&apos;s website or app. It&apos;s usually under History or
            Statements, then Export or Download.
          </p>

          {file ? (
            <div className="flex items-center gap-3 rounded-xl bg-raised p-3 ring-1 ring-foreground/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <FileText className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-footnote font-medium text-foreground">{file.name}</span>
                <span className="text-caption text-muted-foreground">{formatSize(file.size)}</span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label="Remove file" onClick={() => setFile(null)}>
                <X />
              </Button>
            </div>
          ) : (
            <label
              htmlFor={inputId}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                choose(e.dataTransfer.files[0]);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
                dragging ? "border-primary bg-primary/5" : "border-border hover:border-foreground/30 hover:bg-raised",
              )}
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <FileUp className="size-5" />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-footnote font-medium text-foreground">
                  Drop your statement here, or <span className="text-primary">choose a file</span>
                </span>
                <span className="text-caption text-muted-foreground">Up to 10 MB</span>
              </span>
              <span className="flex flex-wrap justify-center gap-1.5">
                {FORMATS.map((f) => (
                  <span key={f.label} className="rounded-md bg-muted px-1.5 py-0.5 text-caption text-muted-foreground">
                    {f.label}
                  </span>
                ))}
              </span>
              <input
                id={inputId}
                type="file"
                accept={EXTENSIONS.join(",")}
                className="sr-only"
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}

          {problem && (
            <p role="alert" className="text-caption text-destructive">
              {problem}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button disabled={!file} onClick={submit}>
              Import
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
