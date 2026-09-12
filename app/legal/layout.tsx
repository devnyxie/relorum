export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-2xl px-6 py-20">
        <a
          href="/"
          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          ← Relorum
        </a>
        {children}
      </div>
    </main>
  );
}
