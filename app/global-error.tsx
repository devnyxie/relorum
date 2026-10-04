"use client";

import "./globals.css";

// Last resort: an error in the root layout itself, which replaces the whole
// document, so it renders its own html/body and avoids anything that depends
// on the layout (fonts, providers, the shadcn components that need them).
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-dvh items-center justify-center bg-background p-6 font-sans text-foreground antialiased">
        <div className="flex max-w-sm flex-col items-center gap-4 text-center">
          <h1 className="text-title3 font-medium">Something went wrong</h1>
          <p className="text-callout text-muted-foreground">Relorum hit an unexpected error. Your data is safe.</p>
          <button
            type="button"
            onClick={reset}
            className="h-11 rounded-lg bg-primary px-5 text-callout font-medium text-primary-foreground"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
