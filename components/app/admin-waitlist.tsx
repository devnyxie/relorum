"use client";

import { useEffect, useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listWaitlist, type WaitlistEntry } from "@/lib/admin-api";

export function AdminWaitlist() {
  const [entries, setEntries] = useState<WaitlistEntry[] | null>(null);

  useEffect(() => {
    listWaitlist()
      .then(setEntries)
      .catch(() => {
        toast.error("Couldn't load the waitlist");
        setEntries([]);
      });
  }, []);

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-headline font-medium tracking-tight text-foreground">Waitlist</h1>
      </div>

      <div className="mx-auto w-full max-w-2xl flex-1 p-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="size-4 text-muted-foreground" />
              Signups
            </CardTitle>
            <CardDescription>
              Everyone who's joined the waitlist, most recent first.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {entries === null ? (
              <div className="flex items-center gap-2 text-footnote text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading…
              </div>
            ) : entries.length === 0 ? (
              <p className="text-footnote text-muted-foreground">No signups yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-footnote">
                  <tbody>
                    {entries.map((entry) => (
                      <tr key={entry.id} className="last:[&_td]:border-b-0">
                        <td className="border-b border-border/50 py-1.5 pr-3 text-foreground">
                          {entry.email}
                        </td>
                        <td className="border-b border-border/50 py-1.5 text-right tabular-nums text-muted-foreground">
                          {new Date(entry.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
