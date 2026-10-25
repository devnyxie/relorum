"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Loader2, Mail } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiUrl, isApiConfigured } from "@/lib/api-config";
import { EMAIL_MAX_LENGTH, isPlausibleEmail } from "@/lib/account-fields";

function openMailtoFallback(email: string) {
  const subject = encodeURIComponent("Waitlist");
  const body = encodeURIComponent(`Please add me to the waitlist: ${email}`);
  window.location.href = `mailto:hello@relorum.com?subject=${subject}&body=${body}`;
}

export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Read the live DOM value instead of trusting only the `email` state:
    // browser autofill and some paste paths can set the input's value
    // without firing React's onChange, leaving `email` stale while the
    // field visibly shows text — which made a perfectly valid, already
    //-filled-in address get rejected as "invalid" on submit.
    const inputEl = e.currentTarget.elements.namedItem("email") as HTMLInputElement | null;
    const trimmed = (inputEl?.value ?? email).trim();
    if (trimmed !== email) setEmail(trimmed);
    if (!isPlausibleEmail(trimmed)) {
      toast.error("Enter a valid email");
      return;
    }

    // No API configured yet (or this build never got NEXT_PUBLIC_API_URL) —
    // straight to the mailto fallback, no network call to fail first.
    if (!isApiConfigured()) {
      openMailtoFallback(trimmed);
      toast.info("We'll add you by hand", {
        description: "Send the email that just opened and you're on the list.",
      });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(apiUrl("/waitlist"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      if (!res.ok) throw new Error("request failed");
      toast.success("You're on the list", {
        description: "We'll email you when Relorum is ready.",
      });
      setSuccess(true);
    } catch {
      openMailtoFallback(trimmed);
      toast.info("We'll add you by hand", {
        description: "Send the email that just opened and you're on the list.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "flex w-full max-w-xs items-center gap-1 rounded-full border border-border bg-card p-1 pl-3 sm:pl-4",
        "transition-colors focus-within:border-[color-mix(in_oklab,var(--primary)_45%,var(--border))]",
        "focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_18%,transparent)]",
      )}
    >
      <Mail className="size-4 shrink-0 text-faint" />
      <Input
        type="email"
        name="email"
        required
        maxLength={EMAIL_MAX_LENGTH}
        autoCapitalize="none"
        spellCheck={false}
        disabled={success}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email"
        aria-label="Email address"
        className="h-8 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:border-transparent focus-visible:ring-0 disabled:bg-transparent disabled:opacity-100 dark:disabled:bg-transparent"
      />
      <Button
        type="submit"
        disabled={loading || success}
        className="h-8 w-[4.75rem] shrink-0 justify-center overflow-hidden rounded-full px-0 disabled:opacity-100"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {loading ? (
            <motion.span
              key="loading"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.15 }}
              className="flex items-center"
            >
              <Loader2 className="size-3.5 animate-spin" />
            </motion.span>
          ) : success ? (
            <motion.span
              key="success"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.15 }}
              className="flex items-center"
            >
              <Check className="size-3.5" />
            </motion.span>
          ) : (
            <motion.span
              key="idle"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-1.5"
            >
              Join
              <ArrowRight className="size-3.5 transition-transform group-hover/button:translate-x-0.5" />
            </motion.span>
          )}
        </AnimatePresence>
      </Button>
    </form>
  );
}
