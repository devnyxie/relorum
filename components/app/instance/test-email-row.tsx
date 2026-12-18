"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { sendTestEmail } from "@/lib/instance-api";
import { Button } from "@/components/ui/button";
import { SettingsRow } from "@/components/app/settings/settings-list";

type Result = { ok: true; to: string } | { ok: false; error: string };

// The mail server's reply stays on screen: it's what the owner needs to fix
// the settings.
export function TestEmailRow() {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function send() {
    setSending(true);
    setResult(null);
    try {
      const { sent_to } = await sendTestEmail();
      setResult({ ok: true, to: sent_to });
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : "request failed" });
    } finally {
      setSending(false);
    }
  }

  return (
    <SettingsRow
      label="Test email"
      description={
        result === null ? (
          "Sends a test to your own address."
        ) : result.ok ? (
          <>Sent to <span className="text-foreground">{result.to}</span>. If it isn&apos;t in your inbox, check spam.</>
        ) : (
          <span role="alert" className="text-destructive break-words">
            Didn&apos;t send: {result.error}
          </span>
        )
      }
    >
      <Button variant="outline" size="sm" onClick={send} disabled={sending}>
        {sending && <Loader2 className="animate-spin" />}
        {result ? "Send again" : "Send"}
      </Button>
    </SettingsRow>
  );
}
